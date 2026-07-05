"""Meta Ray-Ban tarzı kamera + AI asistan prototipi — backend.

Telefon kamerasından yakalanan kareyi Claude'un görüntü anlama (vision)
yeteneğine gönderir ve kısa, sesli okumaya uygun Türkçe yanıt döner.
"""

import base64
import binascii
import logging
import os
from pathlib import Path

import anthropic
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

load_dotenv()

logger = logging.getLogger("uvicorn.error")

MODEL = "claude-opus-4-8"
WEB_DIR = Path(__file__).resolve().parent.parent / "web"

SYSTEM_PROMPT = (
    "Sen bir akıllı gözlük asistanısın (Meta Ray-Ban Display benzeri bir deneyim "
    "simüle ediliyor). Kullanıcının kamerasından gelen görüntüyü analiz ediyorsun. "
    "Yanıtların gözlük ekranında gösterilecek ve sesli okunacak: kısa, net, "
    "1-3 cümlelik Türkçe yanıtlar ver. Madde işareti, başlık veya markdown kullanma."
)

MODE_PROMPTS = {
    "describe": "Şu an ne görüyorum? Sahneyi kısaca tarif et.",
    "translate": (
        "Görüntüdeki yazılı metni bul ve Türkçeye çevir. Yalnızca çeviriyi söyle; "
        "metin zaten Türkçeyse bunu belirt. Okunabilir metin yoksa 'Görüntüde "
        "okunabilir metin bulamadım' de."
    ),
}


class HistoryTurn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str


class AnalyzeRequest(BaseModel):
    image: str = Field(description="Base64 kodlu JPEG kare (data: öneki olmadan)")
    question: str | None = None
    mode: str = Field(default="describe", pattern="^(describe|ask|translate)$")
    history: list[HistoryTurn] = Field(default_factory=list, max_length=12)


app = FastAPI(title="myllm — kamera AI asistan prototipi")

_api_key = os.environ.get("ANTHROPIC_API_KEY")
if not _api_key:
    logger.warning(
        "ANTHROPIC_API_KEY tanımlı değil — /api/analyze çağrıları 503 dönecek. "
        ".env.example dosyasını .env olarak kopyalayıp anahtarınızı girin."
    )
client = anthropic.Anthropic(api_key=_api_key) if _api_key else None


@app.get("/")
def index() -> FileResponse:
    return FileResponse(WEB_DIR / "index.html")


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest) -> dict:
    if client is None:
        raise HTTPException(
            status_code=503,
            detail="Sunucuda ANTHROPIC_API_KEY tanımlı değil. .env dosyasına anahtarınızı ekleyin.",
        )

    image_b64 = req.image.split(",", 1)[-1].strip()
    try:
        raw = base64.b64decode(image_b64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="Geçersiz base64 görüntü verisi.")
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Görüntü çok büyük (en fazla 5 MB).")

    if req.mode == "ask":
        question = (req.question or "").strip()
        if not question:
            raise HTTPException(status_code=400, detail="'ask' modunda bir soru gerekli.")
    else:
        question = MODE_PROMPTS[req.mode]

    messages: list[dict] = [
        {"role": turn.role, "content": turn.content} for turn in req.history
    ]
    messages.append(
        {
            "role": "user",
            "content": [
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": "image/jpeg",
                        "data": image_b64,
                    },
                },
                {"type": "text", "text": question},
            ],
        }
    )

    try:
        response = client.messages.create(
            model=MODEL,
            max_tokens=1024,
            system=SYSTEM_PROMPT,
            messages=messages,
        )
    except anthropic.RateLimitError:
        raise HTTPException(status_code=429, detail="Hız sınırı aşıldı, biraz sonra tekrar deneyin.")
    except anthropic.AuthenticationError:
        raise HTTPException(status_code=503, detail="API anahtarı geçersiz.")
    except anthropic.APIStatusError as e:
        logger.error("Anthropic API hatası: %s %s", e.status_code, e.message)
        raise HTTPException(status_code=502, detail="AI servisinde bir hata oluştu.")
    except anthropic.APIConnectionError:
        raise HTTPException(status_code=502, detail="AI servisine bağlanılamadı.")

    answer = next((b.text for b in response.content if b.type == "text"), "")
    return {
        "answer": answer,
        "question": question,
        "usage": {
            "input_tokens": response.usage.input_tokens,
            "output_tokens": response.usage.output_tokens,
        },
    }


app.mount("/", StaticFiles(directory=WEB_DIR), name="static")
