
"use strict";

/* =====================================================
   FARMVOICE AI
   COMPLETE FRONTEND JAVASCRIPT
   Automatic Voice Startup + Camera + Upload + AI
===================================================== */

const $ = id => document.getElementById(id);

let recognition = null;
let listening = false;
let voiceEnabled = false;
let lastSpokenMessage = "";
let selectedImage = null;
let cameraStream = null;
let currentPage = "dashboard";
let voiceMode = "activation";
let selectedCrop = "";
let currentLanguage = "english";
let recognitionBlocked = false;

const languages = {
    english: "en-NG",
    hausa: "ha-NG",
    yoruba: "yo-NG",
    igbo: "ig-NG"
};

/* =====================================================
   GENERAL HELPERS
===================================================== */

function setStatus(message) {
    if ($("voiceStatus")) $("voiceStatus").textContent = message;
}

function vibrate(pattern = [120]) {
    if ("vibrate" in navigator) navigator.vibrate(pattern);
}

function speak(message, callback) {
    lastSpokenMessage = message;
    setStatus(message);

    if (!voiceEnabled || !("speechSynthesis" in window)) {
        if (callback) callback();
        return;
    }

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = languages[currentLanguage] || "en-NG";
    utterance.rate = 0.9;
    utterance.pitch = 1;

    utterance.onstart = () => vibrate([80]);

    utterance.onend = () => {
        if (callback) callback();
    };

    utterance.onerror = () => {
        setStatus("Speech output is unavailable.");
        if (callback) callback();
    };

    window.speechSynthesis.speak(utterance);
}

function ask(message) {
    speak(message, () => {
        setTimeout(startListening, 400);
    });
}

function showMessage(id, message, success = true) {
    const element = $(id);
    if (!element) return;

    element.textContent = message;
    element.style.color = success ? "#245c35" : "#a13d30";
}

function money(value) {
    return "₦" + Number(value || 0).toLocaleString("en-NG");
}

/* =====================================================
   NUMBER RECOGNITION
===================================================== */

function getMenuNumber(input) {
    const text = String(input || "")
        .toLowerCase()
        .replace(/[.,!?]/g, " ")
        .trim();

    const words = {
        one: 1, first: 1,
        two: 2, second: 2,
        three: 3, third: 3,
        four: 4, fourth: 4,
        five: 5, fifth: 5,
        six: 6, sixth: 6,
        seven: 7, seventh: 7,
        eight: 8, eighth: 8
    };

    if (/^[1-8]$/.test(text)) return Number(text);
    if (words[text]) return words[text];

    const explicit = text.match(
        /\b(?:option|number|choice)\s+(one|two|three|four|five|six|seven|eight|first|second|third|fourth|fifth|sixth|seventh|eighth|[1-8])\b/
    );

    if (explicit) {
        return words[explicit[1]] || Number(explicit[1]);
    }

    const digit = text.match(/\b([1-8])\b/);
    if (digit) return Number(digit[1]);

    for (const [word, number] of Object.entries(words)) {
        if (new RegExp("\\b" + word + "\\b").test(text)) {
            return number;
        }
    }

    return null;
}

/* =====================================================
   SPEECH RECOGNITION
===================================================== */

function createRecognition() {
    const SpeechRecognition =
        window.SpeechRecognition ||
        window.webkitSpeechRecognition;

    if (!SpeechRecognition) return null;

    const speech = new SpeechRecognition();

    speech.lang = languages[currentLanguage] || "en-NG";
    speech.continuous = false;
    speech.interimResults = false;
    speech.maxAlternatives = 1;

    speech.onstart = () => {
        listening = true;
        recognitionBlocked = false;
        setStatus("Listening. Speak now.");
        vibrate([100, 60, 100]);
    };

    speech.onresult = event => {
        const transcript =
            event.results[event.results.length - 1][0]
                .transcript.toLowerCase().trim();

        if ($("voiceTranscript")) {
            $("voiceTranscript").textContent = transcript;
        }

        listening = false;
        processVoiceCommand(transcript);
    };

    speech.onerror = event => {
        listening = false;

        const messages = {
            "not-allowed": "Microphone permission is needed. Tap the voice button once and allow microphone access.",
            "service-not-allowed": "Speech recognition is blocked by the browser.",
            "no-speech": "I did not hear anything. Please try again.",
            "network": "Speech recognition needs an internet connection.",
            "audio-capture": "No microphone was detected.",
            "aborted": "Listening stopped."
        };

        setStatus(
            messages[event.error] ||
            "Voice recognition encountered a problem."
        );

        if (
            event.error === "not-allowed" ||
            event.error === "service-not-allowed"
        ) {
            recognitionBlocked = true;
        }

        if (event.error === "no-speech" && voiceEnabled) {
            vibrate([200, 100, 200]);
            setTimeout(startListening, 1000);
        }
    };

    speech.onend = () => {
        listening = false;
    };

    return speech;
}

function startListening() {
    if (!voiceEnabled || listening || recognitionBlocked) return;

    if (!recognition) recognition = createRecognition();

    if (!recognition) {
        setStatus("Voice recognition is not supported in this browser.");
        return;
    }

    try {
        recognition.lang = languages[currentLanguage] || "en-NG";
        recognition.start();
    } catch (error) {
        console.warn("Listening could not start:", error);
        setStatus("Tap the voice button once to allow microphone access.");
    }
}

function stopListening() {
    if (recognition && listening) {
        try {
            recognition.stop();
        } catch (error) {
            console.warn(error);
        }
    }

    listening = false;
}

/* =====================================================
   AUTOMATIC VOICE ACTIVATION
===================================================== */

function startAutomaticVoice() {
    voiceEnabled = true;
    voiceMode = "activation";

    if ($("activationOverlay")) {
        $("activationOverlay").classList.add("hidden");
    }

    recognition = createRecognition();

    if (!recognition) {
        setStatus("Voice recognition is not supported. You can use the application buttons.");
        return;
    }

    ask(
        "Welcome to FarmVoice AI. Your farm, your voice. " +
        "Please say YES to activate the voice system."
    );
}

function activateVoice() {
    voiceEnabled = true;
    recognitionBlocked = false;

    if ($("activationOverlay")) {
        $("activationOverlay").classList.add("hidden");
    }

    if (!recognition) recognition = createRecognition();

    if (!recognition) {
        setStatus("Voice recognition is not supported by this browser.");
        return;
    }

    if (voiceMode === "activation") {
        startListening();
    } else {
        ask(
            "Welcome to FarmVoice AI. " +
            "Please say YES to activate the voice system."
        );
        voiceMode = "activation";
    }
}

function activateWithoutVoice() {
    voiceEnabled = false;

    $("activationOverlay")?.classList.add("hidden");

    setStatus("FarmVoice AI is ready. Voice features are disabled.");
    loadDashboard();
}

/* =====================================================
   MAIN VOICE MENU
===================================================== */

function showMainMenu() {
    voiceMode = "menu";

    ask(
        "Welcome to FarmVoice AI. Your farm, your voice. " +
        "Please choose an option. " +
        "Say 1 for crop scanning. " +
        "Say 2 for inventory. " +
        "Say 3 for harvest records. " +
        "Say 4 for sales. " +
        "Say 5 for expenses. " +
        "Say 6 for reminders. " +
        "Say 7 for farm summary. " +
        "Say 8 for help."
    );
}

function showHelp() {
    ask(
        "FarmVoice AI help. " +
        "Say 1 for crop scanning. " +
        "Say 2 for inventory. " +
        "Say 3 for harvest. " +
        "Say 4 for sales. " +
        "Say 5 for expenses. " +
        "Say 6 for reminders. " +
        "Say 7 for farm summary. " +
        "Say 8 to hear help again. " +
        "You can say repeat at any time."
    );
}

/* =====================================================
   VOICE COMMAND ROUTER
===================================================== */

function processVoiceCommand(command) {
    if (!command) {
        ask("I did not hear anything. Please try again.");
        return;
    }

    command = command.toLowerCase().replace(/[.,!?]/g, " ").trim();

    // Initial YES activation.
    if (voiceMode === "activation") {
        if (/\b(yes|yeah|yep|activate|start)\b/.test(command)) {
            voiceMode = "menu";

            speak(
                "Voice system activated. Welcome to FarmVoice AI.",
                showMainMenu
            );
            return;
        }

        ask("I did not hear YES. Please say YES to activate FarmVoice AI.");
        return;
    }

    if (/\b(repeat|say that again)\b/.test(command)) {
        ask(lastSpokenMessage || "FarmVoice AI is ready.");
        return;
    }

    if (/\b(help|instructions)\b/.test(command)) {
        showHelp();
        return;
    }

    if (/\b(cancel|stop|go back)\b/.test(command)) {
        stopCamera();
        voiceMode = "menu";
        ask("The current action has been cancelled. " + "Say a number from 1 to 8.");
        return;
    }

    if (voiceMode === "crop") {
        handleCropChoice(command);
        return;
    }

    if (voiceMode === "imageSource") {
        handleImageSourceChoice(command);
        return;
    }

    if (voiceMode === "afterImage") {
        if (/\b(analyze|analyse|check crop|scan crop)\b/.test(command)) {
            analyzeCrop();
        } else {
            ask("Say analyze crop when you are ready.");
        }
        return;
    }

    if (voiceMode !== "menu") return;

    const choice = getMenuNumber(command);

    if (choice === 1 || /\b(scan crop|crop scan|crop disease|check crop)\b/.test(command)) {
        startCropFlow();
        return;
    }

    if (choice === 2 || /\binventory\b/.test(command)) {
        openPage("inventory");
        ask("Inventory opened.");
        return;
    }

    if (choice === 3 || /\bharvest\b/.test(command)) {
        openPage("harvest");
        ask("Harvest records opened.");
        return;
    }

    if (choice === 4 || /\bsales\b/.test(command)) {
        openPage("sales");
        ask("Sales opened.");
        return;
    }

    if (choice === 5 || /\bexpenses?\b/.test(command)) {
        openPage("expenses");
        ask("Expenses opened.");
        return;
    }

    if (choice === 6 || /\breminders?\b/.test(command)) {
        openPage("reminders");
        ask("Reminders opened.");
        return;
    }

    if (choice === 7 || /\b(farm summary|farm report|summary)\b/.test(command)) {
        readFarmSummary();
        return;
    }

    if (choice === 8) {
        showHelp();
        return;
    }

    if (/\b(dashboard|home)\b/.test(command)) {
        openPage("dashboard");
        ask("Dashboard opened.");
        return;
    }

    if (/\blarge text\b/.test(command)) {
        document.body.classList.toggle("large-text");
        ask("Text size changed.");
        return;
    }

    ask("I did not recognize that option. Please say a number from 1 to 8.");
}

/* =====================================================
   PAGE NAVIGATION
===================================================== */

function openPage(pageName) {
    const page = $(pageName);

    if (!page || !page.classList.contains("page")) return;

    stopListening();

    document.querySelectorAll(".page").forEach(section => {
        section.classList.remove("active");
    });

    document.querySelectorAll(".nav-link[data-page]").forEach(button => {
        button.classList.remove("active");
    });

    page.classList.add("active");

    const navButton = document.querySelector(
        `.nav-link[data-page="${pageName}"]`
    );

    if (navButton) navButton.classList.add("active");

    currentPage = pageName;
    window.scrollTo({ top: 0, behavior: "smooth" });

    const loaders = {
        dashboard: loadDashboard,
        inventory: loadInventory,
        harvest: loadHarvest,
        sales: loadSales,
        expenses: loadExpenses,
        reminders: loadReminders
    };

    if (loaders[pageName]) loaders[pageName]();
}

document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => openPage(button.dataset.page));
});

document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => openPage(button.dataset.go));
});

/* =====================================================
   CROP SCANNING
===================================================== */

function startCropFlow() {
    openPage("scan");

    voiceMode = "crop";
    selectedCrop = "";
    selectedImage = null;

    if ($("cropName")) $("cropName").value = "";
    if ($("cropImage")) $("cropImage").value = "";
    if ($("photoPreview")) $("photoPreview").hidden = true;
    if ($("cropResult")) $("cropResult").hidden = true;

    ask(
        "Welcome to the crop scanner. " +
        "Choose your crop. " +
        "Say 1 for maize. " +
        "Say 2 for tomato. " +
        "Say 3 for cassava."
    );
}

function handleCropChoice(command) {
    const text = command.toLowerCase();
    let crop = "";

    if (/\b(maize|corn)\b/.test(text)) {
        crop = "maize";
    } else if (/\btomato(es)?\b/.test(text)) {
        crop = "tomato";
    } else if (/\bcassava\b/.test(text)) {
        crop = "cassava";
    } else {
        const number = getMenuNumber(text);
        if (number === 1) crop = "maize";
        if (number === 2) crop = "tomato";
        if (number === 3) crop = "cassava";
    }

    if (!crop) {
        ask("I did not recognize that crop. Say 1 for maize, 2 for tomato, or 3 for cassava.");
        return;
    }

    selectedCrop = crop;

    if ($("cropName")) $("cropName").value = crop;

    voiceMode = "imageSource";

    ask(
        "You selected " + crop + ". " +
        "Choose how to provide your photograph. " +
        "Say 1 to take a new photograph using the camera. " +
        "Say 2 to upload an existing photograph."
    );
}

/* =====================================================
   CAMERA AND UPLOAD CHOICE
===================================================== */

function handleImageSourceChoice(command) {
    const text = command.toLowerCase();
    const number = getMenuNumber(text);

    if (number === 1 || /\b(camera|take photo|take picture)\b/.test(text)) {
        voiceMode = "afterImage";

        ask(
            "You selected camera. " +
            "Please tap the Open Camera button. " +
            "When the camera opens, tap Capture Photo."
        );
        return;
    }

    if (number === 2 || /\b(upload|choose photo|select photo)\b/.test(text)) {
        voiceMode = "afterImage";

        ask(
            "You selected upload. " +
            "Please tap the Upload Crop Photograph button. " +
            "Choose a photograph from your device. " +
            "Then say analyze crop."
        );
        return;
    }

    ask("Please say 1 for camera or 2 for upload.");
}

/* =====================================================
   CAMERA
===================================================== */

async function openCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showMessage("cropResultText", "Camera access is unavailable. Please upload a photograph instead.", false);
        speak("Camera access is unavailable. Please use the upload button.");
        return;
    }

    try {
        stopCamera();

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false
        });

        const video = $("cameraPreview");

        if (!video) {
            stopCamera();
            speak("Camera preview is not available on this page.");
            return;
        }

        video.srcObject = cameraStream;
        video.hidden = false;

        await video.play().catch(() => {});

        if ($("cameraPlaceholder")) $("cameraPlaceholder").hidden = true;
        if ($("photoPreview")) $("photoPreview").hidden = true;
        if ($("capturePhoto")) $("capturePhoto").hidden = false;
        if ($("stopCamera")) $("stopCamera").hidden = false;

        speak("Camera opened. Position your crop photograph and tap Capture Photo.");

    } catch (error) {
        console.error(error);
        showMessage("cropResultText", "Unable to open the camera. Check camera permission or use upload.", false);
        speak("Unable to open the camera. Please use the upload option.");
    }
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    if ($("cameraPreview")) {
        $("cameraPreview").srcObject = null;
        $("cameraPreview").hidden = true;
    }

    if ($("capturePhoto")) $("capturePhoto").hidden = true;
    if ($("stopCamera")) $("stopCamera").hidden = true;
}

function capturePhoto() {
    const video = $("cameraPreview");
    const canvas = $("cameraCanvas");

    if (!video || !canvas || !video.videoWidth) {
        speak("The camera is not ready. Please wait and try again.");
        return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(blob => {
        if (!blob) {
            speak("Unable to capture the photograph. Please try again.");
            return;
        }

        selectedImage = new File(
            [blob],
            "farmvoice-crop-photo.jpg",
            { type: "image/jpeg" }
        );

        displaySelectedImage(selectedImage);
        stopCamera();
        voiceMode = "afterImage";

        speak("Photograph captured successfully. Say analyze crop or tap Analyze my crop.");

    }, "image/jpeg", 0.9);
}

/* =====================================================
   UPLOAD BUTTON AND IMAGE PREVIEW
===================================================== */

function createUploadButton() {
    const input = $("cropImage");
    if (!input) return;

    input.accept = "image/*";
    input.removeAttribute("capture");
    input.style.display = "none";

    if ($("uploadCropButton")) return;

    const button = document.createElement("button");
    button.id = "uploadCropButton";
    button.type = "button";
    button.textContent = "Upload Crop Photograph";
    button.className = "primary-button";

    button.style.display = "block";
    button.style.width = "100%";
    button.style.padding = "15px";
    button.style.margin = "12px 0";
    button.style.cursor = "pointer";

    button.addEventListener("click", () => input.click());

    input.insertAdjacentElement("afterend", button);
}

function displaySelectedImage(file) {
    const preview = $("photoPreview");

    if (preview) {
        if (preview.dataset.objectUrl) {
            URL.revokeObjectURL(preview.dataset.objectUrl);
        }

        const objectUrl = URL.createObjectURL(file);
        preview.src = objectUrl;
        preview.dataset.objectUrl = objectUrl;
        preview.hidden = false;
    }

    if ($("cameraPlaceholder")) $("cameraPlaceholder").hidden = true;
    if ($("cropResult")) $("cropResult").hidden = true;
}

function handleImageUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
        showMessage("cropResultText", "Please select a valid image file.", false);
        speak("Please select a valid image file.");
        return;
    }

    selectedImage = file;
    displaySelectedImage(file);
    voiceMode = "afterImage";

    showMessage("cropResultText", "Photograph uploaded and ready for analysis.");

    speak("Photograph uploaded successfully. Say analyze crop or tap Analyze my crop.");
}

/* =====================================================
   AI CROP ANALYSIS
===================================================== */

async function analyzeCrop() {
    const cropName =
        selectedCrop ||
        $("cropName")?.value?.trim().toLowerCase() ||
        "";

    if (!cropName) {
        speak("Please select your crop first.");
        startCropFlow();
        return;
    }

    if (!selectedImage) {
        speak("No photograph has been selected. Please use the camera or upload button.");
        return;
    }

    const formData = new FormData();
    formData.append("image", selectedImage);
    formData.append("crop", cropName);

    const button = $("analyzeCrop");

    if (button) {
        button.disabled = true;
        button.textContent = "Analyzing...";
    }

    showMessage("cropResultText", "Analyzing your crop photograph. Please wait.");
    speak("Your crop photograph is being analyzed. Please wait.");

    try {
        const result = await api("/api/analyze", {
            method: "POST",
            body: formData
        });

        const panel = $("cropResult");

        if (panel) {
            panel.replaceChildren();
            panel.hidden = false;

            const heading = document.createElement("h3");
            const prediction = document.createElement("p");
            const confidence = document.createElement("p");
            const message = document.createElement("p");

            if (result.status === "crop_mismatch") {
                heading.textContent = "Crop mismatch";
            } else if (result.status === "uncertain") {
                heading.textContent = "Uncertain result";
            } else {
                heading.textContent = "Crop analysis result";
            }

            prediction.textContent = "Prediction: " + (result.prediction || "Not available");
            confidence.textContent = "Confidence: " + (result.confidence ?? "Not available") + "%";
            message.textContent = result.message || "";

            panel.append(heading, prediction, confidence, message);
        }

        showMessage("cropResultText", "Crop analysis completed.");

        const spokenResult =
            "Crop analysis completed. " +
            "The model prediction is " +
            (result.prediction || "not available") +
            ". Confidence is " +
            (result.confidence ?? "not available") +
            " percent. " +
            (result.message || "") +
            " This is a preliminary AI suggestion, not a confirmed diagnosis. " +
            "Please consult an agricultural extension officer before deciding on treatment.";

        voiceMode = "menu";
        vibrate([150, 80, 150]);
        speak(spokenResult, showMainMenu);

    } catch (error) {
        console.error(error);
        showMessage("cropResultText", error.message || "Crop analysis failed.", false);
        ask("Crop analysis could not be completed. " + (error.message || "Please try again."));

    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Analyze my crop";
        }
    }
}

/* =====================================================
   CAMERA AND UPLOAD EVENT LISTENERS
===================================================== */

$("openCamera")?.addEventListener("click", openCamera);
$("capturePhoto")?.addEventListener("click", capturePhoto);

$("stopCamera")?.addEventListener("click", () => {
    stopCamera();

    if ($("cameraPlaceholder")) $("cameraPlaceholder").hidden = false;

    speak("Camera stopped.");
});

$("cropImage")?.addEventListener("change", handleImageUpload);
$("analyzeCrop")?.addEventListener("click", analyzeCrop);

/* =====================================================
   API HELPER
===================================================== */

async function api(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...(options.body instanceof FormData
                ? {}
                : { "Content-Type": "application/json" }),
            ...(options.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || data.message || "Something went wrong.");
    }

    return data;
}

/* =====================================================
   DASHBOARD
===================================================== */

async function loadDashboard() {
    try {
        const data = await api("/api/dashboard");

        if ($("inventoryCount")) {
            $("inventoryCount").textContent =
                data.inventory_items ?? data.inventory_count ?? 0;
        }

        if ($("harvestCount")) {
            $("harvestCount").textContent =
                data.harvest_records ?? data.harvest_count ?? 0;
        }

        if ($("salesTotal")) {
            $("salesTotal").textContent =
                money(data.sales_total ?? data.income);
        }

        if ($("expensesTotal")) {
            $("expensesTotal").textContent =
                money(data.expenses_total ?? data.expenses);
        }

        if ($("profitTotal")) {
            $("profitTotal").textContent =
                money(data.profit ?? data.balance);
        }

    } catch (error) {
        setStatus("Could not load dashboard: " + error.message);
    }
}

/* =====================================================
   RECORD DISPLAY
===================================================== */

function emptyList(containerId, message) {
    const container = $(containerId);
    if (!container) return;

    container.replaceChildren();

    const paragraph = document.createElement("p");
    paragraph.className = "muted";
    paragraph.textContent = message;

    container.appendChild(paragraph);
}

function addRecord(containerId, title, details, deleteUrl) {
    const container = $(containerId);
    if (!container) return;

    const card = document.createElement("article");
    card.className = "record-item";

    const information = document.createElement("div");
    const heading = document.createElement("strong");
    const description = document.createElement("small");

    heading.textContent = title || "Untitled record";
    description.textContent = details || "";

    information.append(heading, description);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-button";
    deleteButton.textContent = "Delete";

    deleteButton.addEventListener("click", async () => {
        if (!confirm("Delete this record?")) return;

        try {
            await api(deleteUrl, { method: "DELETE" });
            card.remove();
            await loadDashboard();
            speak("Record deleted.");
        } catch (error) {
            alert(error.message);
        }
    });

    card.append(information, deleteButton);
    container.appendChild(card);
}

/* =====================================================
   INVENTORY
===================================================== */

async function loadInventory() {
    try {
        const response = await api("/api/inventory");
        const records = Array.isArray(response) ? response : response.items || [];

        const container = $("inventoryList");
        if (!container) return;

        container.replaceChildren();

        if (!records.length) {
            emptyList("inventoryList", "No inventory items recorded yet.");
            return;
        }

        records.forEach(item => {
            addRecord(
                "inventoryList",
                item.name,
                `${item.quantity} ${item.unit}`,
                `/api/inventory/${item.id}`
            );
        });

    } catch (error) {
        setStatus(error.message);
    }
}

$("inventoryForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const data = {
        name: $("inventoryName")?.value.trim(),
        quantity: $("inventoryQuantity")?.value,
        unit: $("inventoryUnit")?.value.trim()
    };

    try {
        const result = await api("/api/inventory", {
            method: "POST",
            body: JSON.stringify(data)
        });

        event.target.reset();
        if ($("inventoryUnit")) $("inventoryUnit").value = "kg";

        await loadInventory();
        await loadDashboard();

        speak(result.message || "Inventory item saved.");

    } catch (error) {
        alert(error.message);
    }
});

/* =====================================================
   HARVEST
===================================================== */

async function loadHarvest() {
    try {
        const response = await api("/api/harvest");
        const records = Array.isArray(response) ? response : response.items || [];

        const container = $("harvestList");
        if (!container) return;

        container.replaceChildren();

        if (!records.length) {
            emptyList("harvestList", "No harvest records yet.");
            return;
        }

        records.forEach(item => {
            addRecord(
                "harvestList",
                item.crop,
                `${item.quantity} ${item.unit}`,
                `/api/harvest/${item.id}`
            );
        });

    } catch (error) {
        setStatus(error.message);
    }
}

$("harvestForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const data = {
        crop: $("harvestCrop")?.value.trim(),
        quantity: $("harvestQuantity")?.value,
        unit: $("harvestUnit")?.value.trim()
    };

    try {
        const result = await api("/api/harvest", {
            method: "POST",
            body: JSON.stringify(data)
        });

        event.target.reset();
        if ($("harvestUnit")) $("harvestUnit").value = "kg";

        await loadHarvest();
        await loadDashboard();

        speak(result.message || "Harvest recorded.");

    } catch (error) {
        alert(error.message);
    }
});

/* =====================================================
   SALES
===================================================== */

async function loadSales() {
    try {
        const response = await api("/api/sales");
        const records = Array.isArray(response) ? response : response.items || [];

        const container = $("salesList");
        if (!container) return;

        container.replaceChildren();

        if (!records.length) {
            emptyList("salesList", "No sales recorded yet.");
            return;
        }

        records.forEach(item => {
            addRecord(
                "salesList",
                item.item || item.produce,
                `${item.quantity} units | ${money(item.amount)}`,
                `/api/sales/${item.id}`
            );
        });

    } catch (error) {
        setStatus(error.message);
    }
}

$("salesForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const data = {
        produce: $("saleItem")?.value.trim(),
        quantity: $("saleQuantity")?.value,
        amount: $("saleAmount")?.value
    };

    try {
        const result = await api("/api/sales", {
            method: "POST",
            body: JSON.stringify(data)
        });

        event.target.reset();
        await loadSales();
        await loadDashboard();

        speak(result.message || "Sale recorded.");

    } catch (error) {
        alert(error.message);
    }
});

/* =====================================================
   EXPENSES
===================================================== */

async function loadExpenses() {
    try {
        const response = await api("/api/expenses");
        const records = Array.isArray(response) ? response : response.items || [];

        const container = $("expensesList");
        if (!container) return;

        container.replaceChildren();

        if (!records.length) {
            emptyList("expensesList", "No expenses recorded yet.");
            return;
        }

        records.forEach(item => {
            addRecord(
                "expensesList",
                item.description,
                money(item.amount),
                `/api/expenses/${item.id}`
            );
        });

    } catch (error) {
        setStatus(error.message);
    }
}

$("expensesForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const data = {
        description: $("expenseDescription")?.value.trim(),
        amount: $("expenseAmount")?.value
    };

    try {
        const result = await api("/api/expenses", {
            method: "POST",
            body: JSON.stringify(data)
        });

        event.target.reset();
        await loadExpenses();
        await loadDashboard();

        speak(result.message || "Expense recorded.");

    } catch (error) {
        alert(error.message);
    }
});

/* =====================================================
   REMINDERS
===================================================== */

async function loadReminders() {
    try {
        const response = await api("/api/reminders");
        const records = Array.isArray(response) ? response : response.items || [];

        const container = $("remindersList");
        if (!container) return;

        container.replaceChildren();

        if (!records.length) {
            emptyList("remindersList", "No reminders created yet.");
            return;
        }

        records.forEach(item => {
            const card = document.createElement("article");
            card.className = "record-item";

            const information = document.createElement("div");
            const heading = document.createElement("strong");
            const details = document.createElement("small");

            heading.textContent = item.title;
            details.textContent = item.reminder_date || item.date || "No date specified";

            information.append(heading, details);

            const controls = document.createElement("div");

            const complete = document.createElement("button");
            complete.type = "button";
            complete.className = "secondary-button";
            complete.textContent = item.completed ? "Completed" : "Complete";

            complete.addEventListener("click", async () => {
                try {
                    await api(`/api/reminders/${item.id}`, {
                        method: "PUT",
                        body: JSON.stringify({ completed: !item.completed })
                    });

                    await loadReminders();
                    await loadDashboard();
                    speak("Reminder status updated.");

                } catch (error) {
                    alert(error.message);
                }
            });

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "delete-button";
            remove.textContent = "Delete";

            remove.addEventListener("click", async () => {
                if (!confirm("Delete this reminder?")) return;

                try {
                    await api(`/api/reminders/${item.id}`, {
                        method: "DELETE"
                    });

                    await loadReminders();
                    await loadDashboard();
                    speak("Reminder deleted.");

                } catch (error) {
                    alert(error.message);
                }
            });

            controls.append(complete, remove);
            card.append(information, controls);
            container.appendChild(card);
        });

    } catch (error) {
        setStatus(error.message);
    }
}

$("remindersForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const data = {
        title: $("reminderTitle")?.value.trim(),
        date: $("reminderDate")?.value
    };

    try {
        const result = await api("/api/reminders", {
            method: "POST",
            body: JSON.stringify(data)
        });

        event.target.reset();
        await loadReminders();
        await loadDashboard();

        speak(result.message || "Reminder saved.");

    } catch (error) {
        alert(error.message);
    }
});

/* =====================================================
   FARM SUMMARY
===================================================== */

async function readFarmSummary() {
    try {
        const data = await api("/api/dashboard");

        const summary =
            "Your farm summary. " +
            "You have " +
            (data.inventory_items ?? data.inventory_count ?? 0) +
            " inventory items. " +
            (data.harvest_records ?? data.harvest_count ?? 0) +
            " harvest records. " +
            "Your sales total is " +
            money(data.sales_total ?? data.income) +
            ". Your expenses total is " +
            money(data.expenses_total ?? data.expenses) +
            ". Your current balance is " +
            money(data.profit ?? data.balance) +
            ".";

        ask(summary);

    } catch (error) {
        ask("I could not retrieve your farm summary.");
    }
}

/* =====================================================
   ACCESSIBILITY BUTTONS
===================================================== */

$("voiceButton")?.addEventListener("click", () => {
    if (!voiceEnabled) {
        activateVoice();
    } else if (recognitionBlocked) {
        recognitionBlocked = false;
        startListening();
    } else {
        startListening();
    }
});

$("activateVoiceButton")?.addEventListener("click", activateVoice);
$("continueWithoutVoiceButton")?.addEventListener("click", activateWithoutVoice);

$("repeatVoiceButton")?.addEventListener("click", () => {
    if (lastSpokenMessage) {
        speak(lastSpokenMessage, startListening);
    } else {
        showMainMenu();
    }
});

$("helpButton")?.addEventListener("click", showHelp);

$("largeTextButton")?.addEventListener("click", () => {
    document.body.classList.toggle("large-text");
    speak("Text size changed.");
});

/* =====================================================
   INITIALIZATION
===================================================== */

async function initializeFarmVoice() {
    setStatus("FarmVoice AI is loading.");

    createUploadButton();

    try {
        const health = await api("/api/health");

        if (health.status === "online") {
            setStatus("FarmVoice AI is online and ready.");
        }
    } catch (error) {
        setStatus("The server connection could not be confirmed.");
    }

    await loadDashboard();

    // Do not show the activation overlay.
    // Attempt the welcome and listening sequence automatically.
    startAutomaticVoice();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeFarmVoice, { once: true });
} else {
    initializeFarmVoice();
}
