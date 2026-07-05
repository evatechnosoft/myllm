// Gözlük Asistanı — kamera, ses ve AI etkileşimi

const video = document.getElementById("camera");
const canvas = document.getElementById("frame");
const hud = document.getElementById("hud");
const hudStatus = document.getElementById("hud-status");
const hudText = document.getElementById("hud-text");
const noCamera = document.getElementById("no-camera");
const btnDescribe = document.getElementById("btn-describe");
const btnMic = document.getElementById("btn-mic");
const btnTranslate = document.getElementById("btn-translate");
const btnTts = document.getElementById("btn-tts");
const textForm = document.getElementById("text-form");
const textInput = document.getElementById("text-input");

const MAX_EDGE = 1024; // uzun kenar sınırı — token maliyetini düşürür
let ttsEnabled = true;
let busy = false;
const history = []; // {role, content} — yalnızca metin turları

// --- Kamera ---
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    video.srcObject = stream;
  } catch (err) {
    console.error("Kamera açılamadı:", err);
    noCamera.hidden = false;
  }
}

function captureFrame() {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return null;
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
}

// --- HUD ---
function showHud(status, text) {
  hud.hidden = false;
  hudStatus.textContent = status;
  hudText.textContent = text;
}

// --- TTS ---
function speak(text) {
  if (!ttsEnabled || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "tr-TR";
  speechSynthesis.speak(utter);
}

// --- AI çağrısı ---
async function analyze(mode, question) {
  if (busy) return;
  const image = captureFrame();
  if (!image) {
    showHud("HATA", "Kamera görüntüsü henüz hazır değil.");
    return;
  }
  busy = true;
  setButtonsDisabled(true);
  showHud("ANALİZ EDİLİYOR…", question || "");

  try {
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image, mode, question: question || null, history }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `Sunucu hatası (${res.status})`);
    }
    showHud("ASİSTAN", data.answer);
    speak(data.answer);
    // Bağlam: yalnızca metin olarak sakla, son 6 turla sınırla
    history.push({ role: "user", content: data.question });
    history.push({ role: "assistant", content: data.answer });
    while (history.length > 12) history.shift();
  } catch (err) {
    showHud("HATA", err.message);
  } finally {
    busy = false;
    setButtonsDisabled(false);
  }
}

function setButtonsDisabled(disabled) {
  [btnDescribe, btnMic, btnTranslate].forEach((b) => (b.disabled = disabled));
}

// --- Sesli soru (Web Speech API) ---
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "tr-TR";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    const question = event.results[0][0].transcript;
    btnMic.classList.remove("btn-mic-listening");
    analyze("ask", question);
  };
  recognition.onerror = (event) => {
    btnMic.classList.remove("btn-mic-listening");
    if (event.error !== "aborted") {
      showHud("HATA", "Ses tanınamadı: " + event.error);
    }
  };
  recognition.onend = () => btnMic.classList.remove("btn-mic-listening");

  btnMic.addEventListener("click", () => {
    if (btnMic.classList.contains("btn-mic-listening")) {
      recognition.stop();
      return;
    }
    speechSynthesis.cancel();
    btnMic.classList.add("btn-mic-listening");
    showHud("DİNLİYORUM…", "Sorunuzu söyleyin");
    recognition.start();
  });
} else {
  // Tarayıcı ses tanımayı desteklemiyor → yazılı giriş göster
  btnMic.hidden = true;
  textForm.hidden = false;
}

textForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = textInput.value.trim();
  if (!q) return;
  textInput.value = "";
  analyze("ask", q);
});

// --- Butonlar ---
btnDescribe.addEventListener("click", () => analyze("describe"));
btnTranslate.addEventListener("click", () => analyze("translate"));
btnTts.addEventListener("click", () => {
  ttsEnabled = !ttsEnabled;
  btnTts.classList.toggle("off", !ttsEnabled);
  btnTts.textContent = ttsEnabled ? "🔊" : "🔇";
  if (!ttsEnabled) speechSynthesis.cancel();
});

startCamera();
showHud("HAZIR", "Bir mod seçin: sahneyi tarif et, sesli soru sor veya metin çevir.");
