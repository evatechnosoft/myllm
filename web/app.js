// Gözlük Asistanı — kamera, ses ve AI etkileşimi
// İki ürün katmanını simüle eder:
//   "display"   → ekranlı gözlük (Haean / Ray-Ban Display): tam görsel HUD + altyazı
//   "screenless"→ ekransız gözlük (Jinju / Ray-Ban Gen 2): görsel katman solar, yanıt sesle

const video = document.getElementById("camera");
const canvas = document.getElementById("frame");
const hud = document.getElementById("hud");
const hudStatus = document.getElementById("hud-status");
const hudText = document.getElementById("hud-text");
const caption = document.getElementById("caption");
const captionText = document.getElementById("caption-text");
const noCamera = document.getElementById("no-camera");
const sbMode = document.getElementById("sb-mode");
const sbRec = document.getElementById("sb-rec");
const sbClock = document.getElementById("sb-clock");
const btnDescribe = document.getElementById("btn-describe");
const btnMic = document.getElementById("btn-mic");
const btnTranslate = document.getElementById("btn-translate");
const btnMode = document.getElementById("btn-mode");
const btnTts = document.getElementById("btn-tts");
const textForm = document.getElementById("text-form");
const textInput = document.getElementById("text-input");

const MAX_EDGE = 1024; // uzun kenar sınırı — token maliyetini düşürür
let ttsEnabled = true;
let displayMode = true; // true = ekranlı (Display/Haean), false = ekransız (AI/Jinju)
let busy = false;
const history = []; // {role, content} — yalnızca metin turları

// --- Gözlük HUD saati ---
function tickClock() {
  const now = new Date();
  sbClock.textContent =
    String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
}
tickClock();
setInterval(tickClock, 10000);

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

// --- HUD / altyazı ---
function showHud(status, text) {
  hud.hidden = false;
  hudStatus.textContent = status;
  hudText.textContent = text;
}

function showCaption(text) {
  // Altyazı bandı yalnızca ekranlı modda ve çeviri yanıtlarında belirir
  if (!displayMode) {
    caption.hidden = true;
    return;
  }
  caption.hidden = false;
  captionText.textContent = text;
}

// --- TTS ---
function speak(text) {
  if (!ttsEnabled || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "tr-TR";
  speechSynthesis.speak(utter);
}

// --- Mod anahtarı: ekranlı ↔ ekransız ---
function applyMode() {
  document.body.dataset.mode = displayMode ? "display" : "screenless";
  sbMode.textContent = displayMode ? "DISPLAY" : "AI";
  btnMode.textContent = displayMode ? "🕶️ Ekranlı" : "🔇 Ekransız";
  if (!displayMode) caption.hidden = true;
}
btnMode.addEventListener("click", () => {
  displayMode = !displayMode;
  applyMode();
  showHud(
    "MOD",
    displayMode
      ? "Ekranlı gözlük (Haean / Ray-Ban Display): yanıtlar camda görünür."
      : "Ekransız gözlük (Jinju / Ray-Ban Gen 2): yanıtlar öncelikle sesle verilir.",
  );
});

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
  sbRec.hidden = !displayMode;
  showHud("ANALİZ EDİLİYOR…", question || "");
  caption.hidden = true;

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
    // Çeviri sonucu, ekranlı modda altyazı bandında da gösterilir
    if (mode === "translate") showCaption(data.answer);
    speak(data.answer);
    history.push({ role: "user", content: data.question });
    history.push({ role: "assistant", content: data.answer });
    while (history.length > 12) history.shift();
  } catch (err) {
    showHud("HATA", err.message);
  } finally {
    busy = false;
    sbRec.hidden = true;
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

applyMode();
startCamera();
showHud("HAZIR", "Bir mod seçin: sahneyi tarif et, sesli soru sor veya metin çevir.");
