import modal
import subprocess
import time
import base64
import uuid
import struct
import json
from pathlib import Path

app = modal.App("core-memories")

volume = modal.Volume.from_name("core-memories-models")
MODEL_DIR = "/models"

# ── Tuning knobs ────────────────────────────────────────────────────────────────
# GPU type. L40S is roughly 2.5x faster than the old A10G for this Flux workflow and
# costs about the same per image because each image finishes sooner.
# To go back to the old, slower card: GPU = "A10"
GPU = "L40S"
# How long the GPU stays switched on after the last request, in seconds. While it is
# on, the next visitor skips the cold start. Lower = cheaper, higher = faster for
# back-to-back visitors.
KEEP_WARM_SECONDS = 120
# One GPU at a time: a second simultaneous visitor queues behind the first (about one
# image's wait) instead of paying for, and waiting on, a second cold GPU.
MAX_GPU_CONTAINERS = 1

# Shared state between the spawned run_generation container and the web container
job_map     = modal.Dict.from_name("cm-job-map",  create_if_missing=True)
preview_store = modal.Dict.from_name("cm-previews", create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install([
        "git",
        "wget",
        "libgl1",
        "libglib2.0-0",
        "libglib2.0-dev"
    ])
    .pip_install(
        "torch==2.4.1",
        "torchvision==0.19.1",
        "torchaudio==2.4.1",
        "numpy<2",
        extra_options="--index-url https://download.pytorch.org/whl/cu121"
    )
    .pip_install([
        "transformers",
        "accelerate",
        "safetensors",
        "aiohttp",
        "einops",
        "kornia",
        "pyyaml",
        "Pillow",
        "scipy",
        "tqdm",
        "requests",
        "gguf",
        "fastapi[standard]",
        "websocket-client",
    ])
    .run_commands([
        "git clone https://github.com/comfyanonymous/ComfyUI /comfyui",
        "cd /comfyui && pip install -r requirements.txt",
        "cd /comfyui/custom_nodes && git clone https://github.com/city96/ComfyUI-GGUF",
        "cd /comfyui/custom_nodes/ComfyUI-GGUF && pip install -r requirements.txt",
        "cd /comfyui/custom_nodes && git clone https://github.com/kijai/ComfyUI-KJNodes",
    ])
)


@app.cls(
    image=image,
    gpu=GPU,
    volumes={MODEL_DIR: volume},
    timeout=600,
    scaledown_window=KEEP_WARM_SECONDS,
    max_containers=MAX_GPU_CONTAINERS,
)
class ComfyUI:
    """The GPU worker. Only runs while an image is being made (or warming up)."""

    @modal.enter()
    def start(self):
        import requests as req
        import os
        import sys

        comfy_model_dir = Path("/comfyui/models")

        links = [
            ("/models/models/unet/flux1-dev-Q4_K_S.gguf",                   "unet/flux1-dev-Q4_K_S.gguf"),
            ("/models/models/loras/Mavica_Project_light (1).safetensors",    "loras/Mavica_Project_light (1).safetensors"),
            ("/models/models/vae/ae.safetensors",                            "vae/ae.safetensors"),
            ("/models/models/clip/clip_l.safetensors",                       "clip/clip_l.safetensors"),
            ("/models/models/clip/t5xxl_fp8_e4m3fn.safetensors",            "clip/t5xxl_fp8_e4m3fn.safetensors"),
        ]

        for src, dest in links:
            target = comfy_model_dir / dest
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                os.symlink(src, str(target))

        self.process = subprocess.Popen(
            ["python", "main.py", "--listen", "0.0.0.0", "--port", "8188", "--preview-method", "latent2rgb"],
            cwd="/comfyui",
            stdout=sys.stdout,
            stderr=sys.stderr,
        )

        print("Waiting for ComfyUI to start...")
        for i in range(180):
            time.sleep(1)
            try:
                r = req.get("http://127.0.0.1:8188/system_stats", timeout=5)
                if r.status_code == 200:
                    print(f"ComfyUI ready after {i}s")
                    return
            except Exception as e:
                if i % 5 == 0:
                    print(f"Waiting... ({i}s) {e}")

        raise RuntimeError("ComfyUI failed to start within 3 minutes")

    @modal.exit()
    def stop(self):
        if hasattr(self, "process") and self.process.poll() is None:
            self.process.terminate()

    def _fetch_image(self, prompt_id: str, tries: int = 60):
        """Read the finished image for a prompt from ComfyUI. Returns bytes or None."""
        import requests as req

        for attempt in range(tries):
            try:
                history = req.get(f"http://127.0.0.1:8188/history/{prompt_id}", timeout=10).json()
                outputs = history.get(prompt_id, {}).get("outputs")
                if outputs:
                    for node_output in outputs.values():
                        if "images" in node_output:
                            img = node_output["images"][0]
                            return req.get(
                                "http://127.0.0.1:8188/view",
                                params={
                                    "filename": img["filename"],
                                    "subfolder": img["subfolder"],
                                    "type": img["type"],
                                },
                                timeout=30,
                            ).content
            except Exception as e:
                print(f"history fetch attempt {attempt} failed: {e}")
            time.sleep(0.5)
        return None

    @modal.method()
    def warm_up(self, workflow: dict) -> dict:
        """Runs a tiny 1-step image so the models are loaded into GPU memory before the
        visitor's real request arrives. Called when someone opens the album page."""
        import requests as req

        t0 = time.time()
        try:
            submit = req.post("http://127.0.0.1:8188/prompt", json={"prompt": workflow}, timeout=30)
            submit.raise_for_status()
            prompt_id = submit.json()["prompt_id"]
            ok = self._fetch_image(prompt_id, tries=240) is not None
        except Exception as e:
            print(f"warm_up failed: {e}")
            return {"warm": False, "error": str(e)}
        print(f"warm_up done in {time.time() - t0:.1f}s (ok={ok})")
        return {"warm": ok, "seconds": round(time.time() - t0, 1)}

    @modal.method()
    def run_generation(self, workflow: dict, job_id: str) -> dict:
        import websocket as ws_lib
        import requests as req

        client_id = str(uuid.uuid4())
        step_count = 0
        preview_count = 0
        t0 = time.time()

        preview_store[job_id] = {"count": 0, "latest": None}

        ws = ws_lib.WebSocket()
        try:
            ws.connect(f"ws://127.0.0.1:8188/ws?clientId={client_id}", timeout=300)
        except Exception as e:
            print(f"[{job_id}] WebSocket connect failed: {e}")
            ws = None

        prompt_id = None
        try:
            submit = req.post(
                "http://127.0.0.1:8188/prompt",
                json={"prompt": workflow, "client_id": client_id if ws else ""},
                timeout=30,
            )
            if submit.status_code != 200:
                # ComfyUI explains what is wrong with the workflow in the body.
                return {"error": f"ComfyUI rejected the workflow: {submit.text[:500]}"}
            prompt_id = submit.json()["prompt_id"]
            print(f"[{job_id}] prompt_id={prompt_id}")

            while ws:
                try:
                    msg = ws.recv()
                except Exception as e:
                    print(f"[{job_id}] ws.recv() exception: {e}")
                    break

                if isinstance(msg, bytes) and len(msg) > 8:
                    event_type = struct.unpack(">I", msg[:4])[0]
                    if event_type == 1:  # preview JPEG from ComfyUI
                        step_count += 1
                        if step_count % 2 == 0:
                            preview_count += 1
                            try:
                                preview_store[job_id] = {
                                    "count": preview_count,
                                    "latest": base64.b64encode(msg[8:]).decode("utf-8"),  # skip 8-byte header
                                }
                            except Exception as de:
                                print(f"[{job_id}] Dict write error: {de}")

                elif isinstance(msg, str):
                    try:
                        data = json.loads(msg)
                    except Exception:
                        continue
                    msg_type = data.get("type", "")
                    payload = data.get("data", {}) or {}
                    if payload.get("prompt_id") not in (None, prompt_id):
                        continue
                    if msg_type == "executing" and payload.get("node") is None:
                        break  # finished
                    if msg_type == "execution_error":
                        return {"error": f"ComfyUI error: {payload.get('exception_message', 'unknown')}"[:500]}
        except Exception as e:
            return {"error": f"Generation failed: {e}"}
        finally:
            if ws:
                try:
                    ws.close()
                except Exception:
                    pass

        image_bytes = self._fetch_image(prompt_id) if prompt_id else None

        try:
            del preview_store[job_id]
        except Exception:
            pass

        if image_bytes is None:
            return {"error": "Generation timed out"}

        print(f"[{job_id}] done in {time.time() - t0:.1f}s")
        return {"imageData": base64.b64encode(image_bytes).decode("utf-8")}


# ── Web endpoint ────────────────────────────────────────────────────────────────
# Runs on a small, cheap CPU machine. Previously this lived on the GPU class, so every
# status check from the website kept a GPU switched on (and could start extra ones).
# Now the GPU only runs for warm_up and run_generation.
#
# The label keeps the public address the same as before:
#   https://<workspace>--core-memories-comfyui-web.modal.run
web_image = modal.Image.debian_slim(python_version="3.11").pip_install("fastapi[standard]")


@app.function(image=web_image, scaledown_window=300)
@modal.concurrent(max_inputs=50)
@modal.asgi_app(label="core-memories-comfyui-web")
def web():
    from fastapi import FastAPI

    api = FastAPI()

    @api.post("/generate")
    def generate(workflow: dict):
        job_id = str(uuid.uuid4())
        call = ComfyUI().run_generation.spawn(workflow, job_id)
        job_map[job_id] = call.object_id
        return {"job_id": job_id}

    @api.post("/warm")
    def warm(workflow: dict):
        # Fire and forget: boots the GPU and loads the models in the background.
        ComfyUI().warm_up.spawn(workflow)
        return {"warming": True}

    @api.get("/status/{job_id}")
    def status(job_id: str):
        modal_call_id = job_map.get(job_id)
        if not modal_call_id:
            return {"status": "error", "error": "Unknown job"}

        try:
            result = modal.FunctionCall.from_id(modal_call_id).get(timeout=0)
        except TimeoutError:
            response: dict = {"status": "pending"}
            preview_data = preview_store.get(job_id)
            if preview_data:
                response["previewCount"] = preview_data["count"]
                response["latestPreview"] = preview_data["latest"]
            return response
        except Exception as e:
            return {"status": "error", "error": str(e)}

        try:
            del job_map[job_id]
        except Exception:
            pass
        if isinstance(result, dict) and result.get("error"):
            return {"status": "error", "error": result["error"]}
        return {"status": "complete", **result}

    return api
