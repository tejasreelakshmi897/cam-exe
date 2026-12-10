import { useEffect, useRef, useState } from "react";
import { filters } from "../data/filters";
import { saveMemory, getMemories } from "../utils/memoryStorage";
import { enhanceImage } from "../utils/imageProcessor";
import CameraRoll from "./CameraRoll";

import "./CameraStudio.css";
import "./CameraStudioFullscreen.css";

const defaultAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
  grain: 0,
  glow: 0,
  vignette: 0,
};

const defaultCameraSettings = {
  mirror: true,
  flash: false,
  timer: 0,
  ratio: "4:3",
};

const frameColors = {
  Classic: "#ffffff",
  Vintage: "#f1e5cf",
  Midnight: "#24211f",
};

const ratios = {
  "1:1": 1,
  "4:3": 4 / 3,
  "3:4": 3 / 4,
  "16:9": 16 / 9,
  "9:16": 9 / 16,
};

const ratioOptions = [
  "1:1",
  "4:3",
  "3:4",
  "16:9",
  "9:16",
  "FULL",
];

function readSaved(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
}

function getScreenRatio() {
  return window.innerWidth / window.innerHeight;
}

function CameraStudio({ onBack }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const timerRef = useRef(null);
  const capturingRef = useRef(false);
  const swipeRef = useRef(null);
  const captureTokenRef = useRef(0);
  const savedPhotoRef = useRef(null);

  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [facingMode, setFacingMode] = useState("user");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mode, setMode] = useState("photo");

  const [fullscreen, setFullscreen] = useState(false);
  const [screenRatio, setScreenRatio] = useState(getScreenRatio);

  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [latestPhoto, setLatestPhoto] = useState(null);
  const [memoriesOpen, setMemoriesOpen] = useState(false);
  const [sessionCount, setSessionCount] = useState(0);

  const [countdown, setCountdown] = useState(null);
  const [capturing, setCapturing] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [message, setMessage] = useState("");

  const [polaroidFrame, setPolaroidFrame] = useState("Classic");
  const [caption, setCaption] = useState("");
  const [showDate, setShowDate] = useState(true);
  const [photoDate, setPhotoDate] = useState("");

  const [selectedFilter, setSelectedFilter] = useState(() =>
    readSaved("camexe-filter", "None")
  );

  const [adjustments, setAdjustments] = useState(() => ({
    ...defaultAdjustments,
    ...readSaved("camexe-adjustments", {}),
  }));

  const [cameraSettings, setCameraSettings] = useState(() => ({
    ...defaultCameraSettings,
    ...readSaved("camexe-camera-settings", {}),
  }));

  const [presets, setPresets] = useState(() =>
    readSaved("camexe-presets", [])
  );

  const [presetName, setPresetName] = useState("");

  // ==========================================
  // REMEMBER SETTINGS
  // ==========================================

  useEffect(() => {
    localStorage.setItem(
      "camexe-filter",
      JSON.stringify(selectedFilter)
    );
  }, [selectedFilter]);

  useEffect(() => {
    localStorage.setItem(
      "camexe-adjustments",
      JSON.stringify(adjustments)
    );
  }, [adjustments]);

  useEffect(() => {
    localStorage.setItem(
      "camexe-camera-settings",
      JSON.stringify(cameraSettings)
    );
  }, [cameraSettings]);

  useEffect(() => {
    localStorage.setItem(
      "camexe-presets",
      JSON.stringify(presets)
    );
  }, [presets]);

  // ==========================================
  // SCREEN SIZE
  // ==========================================

  useEffect(() => {
    function handleResize() {
      setScreenRatio(getScreenRatio());
    }

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  // ==========================================
  // FULLSCREEN SCROLL LOCK
  // ==========================================

  useEffect(() => {
    if (!fullscreen) return;

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [fullscreen]);

  useEffect(() => {
    function handleKeyDown(event) {
      if (memoriesOpen) return;

      if (
        event.key === "Escape" &&
        fullscreen &&
        !capturingRef.current
      ) {
        setFullscreen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [fullscreen, memoriesOpen]);

  // ==========================================
  // HIGH QUALITY CAMERA STREAM
  // ==========================================

  useEffect(() => {
    if (!cameraOn) return;

    let cancelled = false;
    let currentStream = null;

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            "Camera access requires HTTPS or localhost."
          );
        }

        const stream =
          await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: 3840 },
              height: { ideal: 2160 },
            },
          });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        currentStream = stream;
        streamRef.current = stream;

        const settings = stream
          .getVideoTracks()[0]
          .getSettings();

        console.log("CAM.exe Camera Quality:", {
          width: settings.width,
          height: settings.height,
          frameRate: settings.frameRate,
          megapixels: (
            (settings.width * settings.height) /
            1000000
          ).toFixed(2),
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch (error) {
        console.error(error);

        if (!cancelled) {
          setCameraError(
            "Unable to open camera. Check permissions or HTTPS."
          );

          setCameraOn(false);
          setFullscreen(false);
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;

      if (currentStream) {
        currentStream
          .getTracks()
          .forEach((track) => track.stop());
      }

      if (streamRef.current === currentStream) {
        streamRef.current = null;
      }
    };
  }, [cameraOn, facingMode]);

  // ==========================================
  // RECONNECT CAMERA PREVIEW
  // ==========================================

  useEffect(() => {
    const video = videoRef.current;

    if (!cameraOn || !video || !streamRef.current) {
      return;
    }

    video.srcObject = streamRef.current;

    if (memoriesOpen) {
      video.pause();
    } else {
      video.play().catch(console.error);
    }
  }, [fullscreen, cameraOn, memoriesOpen]);

  useEffect(() => {
    return () => {
      captureTokenRef.current += 1;

      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  // ==========================================
  // CAMERA CONTROLS
  // ==========================================

  function cancelCountdown() {
    captureTokenRef.current += 1;

    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    capturingRef.current = false;
    setCapturing(false);
    setCountdown(null);
  }

  function openCamera() {
    setCameraError("");
    setMessage("");
    setCameraOn(true);
  }

  function closeCamera() {
    cancelCountdown();
    setFullscreen(false);
    setCameraOn(false);
  }

  function switchCamera() {
    if (capturingRef.current) return;

    cancelCountdown();

    setFacingMode((previous) =>
      previous === "user" ? "environment" : "user"
    );
  }

  function openFullscreen() {
    if (capturingRef.current) return;

    setScreenRatio(getScreenRatio());
    setSettingsOpen(false);
    setFullscreen(true);

    if (!cameraOn) {
      openCamera();
    }
  }

  function exitFullscreen() {
    if (capturingRef.current) return;

    cancelCountdown();
    setFullscreen(false);
  }

  function updateAdjustment(name, value) {
    setAdjustments((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function updateCameraSetting(name, value) {
    setCameraSettings((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function changeTimer() {
    const timers = [0, 3, 5, 10];
    const index = timers.indexOf(cameraSettings.timer);

    updateCameraSetting(
      "timer",
      timers[(index + 1) % timers.length]
    );
  }

  // ==========================================
  // CUSTOM FILTER PRESETS
  // ==========================================

  function savePreset() {
    const name = presetName.trim();

    if (!name) {
      setMessage("Enter a preset name.");
      return;
    }

    const id =
      globalThis.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random()}`;

    setPresets((previous) => [
      ...previous,
      {
        id,
        name,
        filter: selectedFilter,
        adjustments: { ...adjustments },
      },
    ]);

    setPresetName("");
    setMessage(`Saved preset: ${name}`);
  }

  function applyPreset(preset) {
    setSelectedFilter(preset.filter);

    setAdjustments({
      ...defaultAdjustments,
      ...preset.adjustments,
    });

    setMessage(`Applied: ${preset.name}`);
  }

  function deletePreset(id) {
    setPresets((previous) =>
      previous.filter((preset) => preset.id !== id)
    );

    setMessage("Preset deleted.");
  }

  // ==========================================
  // FILTER EFFECTS
  // ==========================================

  const activeFilter = filters.find(
    (filter) => filter.name === selectedFilter
  );

  const baseEffect =
    activeFilter?.effect &&
    activeFilter.effect.trim() !== "none"
      ? activeFilter.effect
      : "";

  const videoEffect = `
    ${baseEffect}
    brightness(${adjustments.brightness}%)
    contrast(${adjustments.contrast}%)
    saturate(${adjustments.saturation}%)
    sepia(${adjustments.warmth / 200})
  `.trim();

  const isCreamy =
    selectedFilter === "Creamy Soft Glow";

  const currentRatio =
    cameraSettings.ratio === "FULL"
      ? screenRatio
      : ratios[cameraSettings.ratio] || 4 / 3;

  const previewRatio = String(currentRatio);

  // ==========================================
  // TAKE PHOTO
  // ==========================================

  function takePhoto() {
    const video = videoRef.current;

    if (!cameraOn || !video || video.readyState < 2) {
      setMessage("Start the camera first.");
      return;
    }

    if (capturingRef.current || memoriesOpen) return;

    const token = ++captureTokenRef.current;

    capturingRef.current = true;
    setCapturing(true);
    setMessage("");

    const seconds = Number(cameraSettings.timer);

    if (seconds > 0) {
      let remaining = seconds;

      setCountdown(remaining);

      timerRef.current = setInterval(() => {
        remaining -= 1;

        if (remaining > 0) {
          setCountdown(remaining);
        } else {
          clearInterval(timerRef.current);
          timerRef.current = null;

          setCountdown(null);

          capturePhoto(token);
        }
      }, 1000);
    } else {
      capturePhoto(token);
    }
  }

  // ==========================================
  // HIGH RESOLUTION PHOTO CAPTURE
  // ==========================================

  async function capturePhoto(token) {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || !video.videoWidth) {
      if (token === captureTokenRef.current) {
        capturingRef.current = false;
        setCapturing(false);
        setMessage("Camera is not ready.");
      }

      return;
    }

    let still = null;

    const track =
      streamRef.current?.getVideoTracks()[0];

    try {
      // TRY NATIVE HIGH RESOLUTION STILL CAPTURE

      if (
        track &&
        typeof window.ImageCapture === "function"
      ) {
        try {
          const camera = new window.ImageCapture(track);

          const caps = await camera
            .getPhotoCapabilities()
            .catch(() => null);

          const options = {};

          if (caps?.imageWidth?.max) {
            options.imageWidth = caps.imageWidth.max;
          }

          if (caps?.imageHeight?.max) {
            options.imageHeight = caps.imageHeight.max;
          }

          const blob = await camera.takePhoto(options);

          still = await createImageBitmap(blob);

          if (
            still.width * still.height <
            video.videoWidth * video.videoHeight
          ) {
            still.close();
            still = null;
          }
        } catch (error) {
          console.warn(
            "Still capture unavailable; using video frame",
            error
          );
        }
      }

      if (
        token !== captureTokenRef.current ||
        !track ||
        track !== streamRef.current?.getVideoTracks()[0] ||
        track.readyState !== "live" ||
        !capturingRef.current
      ) {
        return;
      }

      const source = still || video;
      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Canvas unavailable.");
      }

      const sourceWidth = still
        ? still.width
        : video.videoWidth;

      const sourceHeight = still
        ? still.height
        : video.videoHeight;

      const ratio = currentRatio;

      let cropWidth = sourceWidth;
      let cropHeight = sourceHeight;

      if (sourceWidth / sourceHeight > ratio) {
        cropWidth = sourceHeight * ratio;
      } else {
        cropHeight = sourceWidth / ratio;
      }

      const cropX = (sourceWidth - cropWidth) / 2;
      const cropY = (sourceHeight - cropHeight) / 2;

      canvas.width = Math.round(cropWidth);
      canvas.height = Math.round(cropHeight);

      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";

      context.save();

      // MIRROR MODE

      if (
        facingMode === "user" &&
        cameraSettings.mirror
      ) {
        context.translate(canvas.width, 0);
        context.scale(-1, 1);
      }

      context.filter = "none";

      context.drawImage(
        source,
        cropX,
        cropY,
        cropWidth,
        cropHeight,
        0,
        0,
        canvas.width,
        canvas.height
      );

      context.restore();
      context.filter = "none";

      // IMAGE ENHANCEMENT

      enhanceImage(canvas, {
        noiseReduction: 0.20,
        sharpness: 0.18,
        lighting: 0.10,
      });

      // APPLY SELECTED FILTER

      const filterCanvas =
        document.createElement("canvas");

      filterCanvas.width = canvas.width;
      filterCanvas.height = canvas.height;

      const filterContext =
        filterCanvas.getContext("2d");

      if (!filterContext) {
        throw new Error("Filter canvas unavailable.");
      }

      filterContext.drawImage(canvas, 0, 0);

      context.clearRect(
        0,
        0,
        canvas.width,
        canvas.height
      );

      context.save();

      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.filter = videoEffect;

      context.drawImage(filterCanvas, 0, 0);

      context.restore();
      context.filter = "none";

      filterCanvas.width = 0;
      filterCanvas.height = 0;

      // CREAMY GOLDEN BLOOM

      if (isCreamy) {
        const bloomCanvas =
          document.createElement("canvas");

        bloomCanvas.width = canvas.width;
        bloomCanvas.height = canvas.height;

        const bloomContext =
          bloomCanvas.getContext("2d");

        if (bloomContext) {
          bloomContext.drawImage(canvas, 0, 0);

          context.save();

          context.globalAlpha = 0.32;
          context.globalCompositeOperation = "screen";
          context.filter =
            "blur(12px) brightness(1.3)";

          context.drawImage(bloomCanvas, 0, 0);

          context.restore();
        }

        bloomCanvas.width = 0;
        bloomCanvas.height = 0;

        context.fillStyle =
          "rgba(255, 175, 75, 0.06)";

        context.fillRect(
          0,
          0,
          canvas.width,
          canvas.height
        );
      }

      // GLOW

      if (adjustments.glow > 0) {
        const glow = context.createRadialGradient(
          canvas.width / 2,
          canvas.height / 2,
          0,
          canvas.width / 2,
          canvas.height / 2,
          canvas.width * 0.7
        );

        glow.addColorStop(
          0,
          `rgba(255, 226, 190, ${
            adjustments.glow / 250
          })`
        );

        glow.addColorStop(
          1,
          "rgba(255, 226, 190, 0)"
        );

        context.fillStyle = glow;

        context.fillRect(
          0,
          0,
          canvas.width,
          canvas.height
        );
      }

      // VIGNETTE

      if (adjustments.vignette > 0) {
        const vignette =
          context.createRadialGradient(
            canvas.width / 2,
            canvas.height / 2,
            canvas.width * 0.15,
            canvas.width / 2,
            canvas.height / 2,
            canvas.width * 0.75
          );

        vignette.addColorStop(
          0,
          "rgba(0, 0, 0, 0)"
        );

        vignette.addColorStop(
          1,
          `rgba(0, 0, 0, ${
            adjustments.vignette / 110
          })`
        );

        context.fillStyle = vignette;

        context.fillRect(
          0,
          0,
          canvas.width,
          canvas.height
        );
      }

      // FILM GRAIN

      if (adjustments.grain > 0) {
        const imageData = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        );

        const pixels = imageData.data;

        const intensity =
          adjustments.grain * 0.35;

        for (
          let i = 0;
          i < pixels.length;
          i += 4
        ) {
          const noise =
            (Math.random() - 0.5) * intensity;

          pixels[i] += noise;
          pixels[i + 1] += noise;
          pixels[i + 2] += noise;
        }

        context.putImageData(imageData, 0, 0);
      }

      // SIMULATED FLASH

      if (cameraSettings.flash) {
        context.fillStyle =
          "rgba(255, 245, 230, 0.15)";

        context.fillRect(
          0,
          0,
          canvas.width,
          canvas.height
        );

        setFlashActive(true);

        setTimeout(
          () => setFlashActive(false),
          180
        );
      }

      // LOSSLESS PNG EXPORT

      const finalPhoto =
        canvas.toDataURL("image/png");

      if (finalPhoto === "data:,") {
        throw new Error("Unable to encode photo.");
      }

      savedPhotoRef.current = null;

      setPhotoDate(
        new Date().toLocaleDateString("en-GB")
      );

      // POLAROID MODE

      if (mode === "polaroid") {
        setCapturedPhoto(finalPhoto);
        setFullscreen(false);

        setMessage(
          "Your Polaroid is ready to personalize!"
        );
      } else {
        // CONTINUOUS PHOTO CAPTURE

        setCapturedPhoto(null);

        try {
          await saveMemory(
            finalPhoto,
            "photo",
            "A little moment in time"
          );

          if (
            token !== captureTokenRef.current
          ) {
            return;
          }

          setLatestPhoto(finalPhoto);

          setSessionCount(
            (previous) => previous + 1
          );

          setMessage("♡ Saved to Memories");
        } catch (error) {
          console.error(error);

          if (
            token !== captureTokenRef.current
          ) {
            return;
          }

          setCapturedPhoto(finalPhoto);
          setFullscreen(false);

          setMessage(
            "Automatic saving failed. Please download your photo."
          );
        }
      }
    } catch (error) {
      console.error(error);

      if (token === captureTokenRef.current) {
        setMessage("Unable to capture photo.");
      }
    } finally {
      still?.close();

      if (token === captureTokenRef.current) {
        capturingRef.current = false;
        setCapturing(false);
      }
    }
  }

  // ==========================================
  // DOWNLOAD NORMAL PHOTO
  // ==========================================

  async function downloadPhoto() {
    if (!capturedPhoto || capturingRef.current) {
      return;
    }

    capturingRef.current = true;
    setCapturing(true);

    try {
      const link = document.createElement("a");

      link.href = capturedPhoto;
      link.download = `CAMexe-${Date.now()}.png`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      if (savedPhotoRef.current !== capturedPhoto) {
        await saveMemory(
          capturedPhoto,
          "photo",
          "A little moment in time"
        );

        savedPhotoRef.current = capturedPhoto;

        setLatestPhoto(capturedPhoto);

        setSessionCount(
          (previous) => previous + 1
        );
      }

      setMessage(
        "Photo downloaded and saved to Camera Roll!"
      );
    } catch (error) {
      console.error(error);

      setMessage(
        "Unable to complete photo saving."
      );
    } finally {
      capturingRef.current = false;
      setCapturing(false);
    }
  }

  // ==========================================
  // HIGH RESOLUTION POLAROID EXPORT
  // ==========================================

  async function downloadPolaroid() {
    if (!capturedPhoto || capturingRef.current) {
      return;
    }

    capturingRef.current = true;
    setCapturing(true);

    try {
      const image = new Image();

      image.src = capturedPhoto;

      await image.decode();

      const canvas =
        document.createElement("canvas");

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Canvas unavailable.");
      }

      const scale = Math.max(
        1,
        image.naturalWidth / 770
      );

      const width = Math.round(900 * scale);
      const padding = Math.round(65 * scale);

      const photoWidth = width - padding * 2;

      const photoHeight = Math.round(
        photoWidth *
          (image.naturalHeight / image.naturalWidth)
      );

      const bottomSpace =
        Math.round(200 * scale);

      canvas.width = width;

      canvas.height =
        padding + photoHeight + bottomSpace;

      const background =
        frameColors[polaroidFrame];

      const textColor =
        polaroidFrame === "Midnight"
          ? "#ffffff"
          : "#3d342e";

      // DRAW FRAME

      context.fillStyle = background;

      context.fillRect(
        0,
        0,
        canvas.width,
        canvas.height
      );

      // DRAW PHOTO

      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";

      context.drawImage(
        image,
        padding,
        padding,
        photoWidth,
        photoHeight
      );

      context.fillStyle = textColor;
      context.textAlign = "center";
      context.textBaseline = "middle";

      // DRAW CAPTION

      context.font =
        `italic ${38 * scale}px Georgia`;

      const captionText =
        caption.trim().slice(0, 80);

      if (captionText) {
        const maxTextWidth =
          width - 110 * scale;

        const words = captionText.split(/\s+/);

        const lines = [];

        let line = "";

        for (const word of words) {
          const test = line
            ? `${line} ${word}`
            : word;

          if (
            context.measureText(test).width >
              maxTextWidth &&
            line
          ) {
            lines.push(line);
            line = word;
          } else {
            line = test;
          }
        }

        if (line) {
          lines.push(line);
        }

        lines.slice(0, 2).forEach((text, index) => {
          context.fillText(
            text,
            width / 2,
            padding +
              photoHeight +
              (62 + index * 43) * scale,
            maxTextWidth
          );
        });
      }

      // DRAW DATE

      if (showDate && photoDate.trim()) {
        context.font =
          `${24 * scale}px monospace`;

        context.globalAlpha = 0.7;

        context.fillText(
          photoDate.trim(),
          width / 2,
          canvas.height - 43 * scale,
          width - 100 * scale
        );

        context.globalAlpha = 1;
      }

      const finalImage =
        canvas.toDataURL("image/png");

      if (finalImage === "data:,") {
        throw new Error("Unable to encode Polaroid.");
      }

      const link = document.createElement("a");

      link.href = finalImage;

      link.download =
        `CAMexe-Polaroid-${Date.now()}.png`;

      document.body.appendChild(link);

      link.click();
      link.remove();

      try {
        await saveMemory(
          finalImage,
          "polaroid",
          captionText || "A little moment in time"
        );

        setLatestPhoto(finalImage);

        setSessionCount(
          (previous) => previous + 1
        );

        setMessage(
          "Polaroid downloaded and saved to Camera Roll!"
        );
      } catch (error) {
        console.error(error);

        setMessage(
          "Polaroid downloaded, but could not save to Camera Roll."
        );
      }

      canvas.width = 0;
      canvas.height = 0;
    } catch (error) {
      console.error(error);
      setMessage("Unable to create Polaroid.");
    } finally {
      capturingRef.current = false;
      setCapturing(false);
    }
  }

  function retakePhoto() {
    if (capturingRef.current) return;

    setCapturedPhoto(null);
    savedPhotoRef.current = null;
    setMessage("");
  }

  function handleBack() {
    closeCamera();
    onBack?.();
  }

  // ==========================================
  // MEMORIES 2.0 INTEGRATION
  // ==========================================

  useEffect(() => {
    let alive = true;

    getMemories()
      .then((items) => {
        if (alive) {
          const latest = items.find(
            (item) =>
              item.type !== "video" && item.image
          );

          setLatestPhoto(latest?.image || null);
        }
      })
      .catch(console.error);

    return () => {
      alive = false;
    };
  }, []);

  async function refreshLatestPhoto() {
    try {
      const items = await getMemories();

      const latest = items.find(
        (item) =>
          item.type !== "video" && item.image
      );

      setLatestPhoto(latest?.image || null);
    } catch (error) {
      console.error(error);
    }
  }

  function openMemories() {
    if (capturingRef.current) return;

    setSettingsOpen(false);
    setMemoriesOpen(true);
  }

  function closeMemories() {
    setMemoriesOpen(false);
    refreshLatestPhoto();
  }

  // SWIPE UP TO OPEN MEMORIES

  function handleSwipeStart(event) {
    if (event.touches.length !== 1) {
      swipeRef.current = null;
      return;
    }

    swipeRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
    };
  }

  function handleSwipeEnd(event) {
    const start = swipeRef.current;

    swipeRef.current = null;

    if (!start || !event.changedTouches.length) {
      return;
    }

    const touch = event.changedTouches[0];

    const dx = touch.clientX - start.x;
    const dy = start.y - touch.clientY;

    if (
      dy > 65 &&
      dy > Math.abs(dx) * 1.4
    ) {
      openMemories();
    }
  }

  // LATEST PHOTO THUMBNAIL

  function renderMemoryButton() {
    return (
      <button
        type="button"
        className="studio-memory-thumbnail"
        onClick={openMemories}
        disabled={capturing}
        aria-label="Open memories"
      >
        {latestPhoto ? (
          <img
            src={latestPhoto}
            alt="Latest capture"
          />
        ) : (
          <span>▧</span>
        )}

        {sessionCount > 0 && (
          <small>{sessionCount}</small>
        )}
      </button>
    );
  }

  // USE THE NEW CAMERAROLL COMPONENT
  // NO OLD BUILT-IN GALLERY

  function renderMemories() {
    return (
      <CameraRoll
        embedded={true}
        onBack={closeMemories}
        onMemoriesChange={refreshLatestPhoto}
      />
    );
  }

  // ==========================================
  // SHARED CAMERA VIEWFINDER
  // ==========================================

  function renderViewfinder() {
    return (
      <div
        className="studio-viewfinder"
        style={{
          aspectRatio: previewRatio,
          "--camera-ratio": currentRatio,
        }}
      >
        {cameraOn ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{
                filter: videoEffect,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform:
                  facingMode === "user" &&
                  cameraSettings.mirror
                    ? "scaleX(-1)"
                    : "none",
              }}
            />

            <div
              className="studio-grain"
              style={{
                opacity: adjustments.grain / 100,
              }}
            />

            <div
              className="studio-glow"
              style={{
                opacity: adjustments.glow / 100,
              }}
            />

            <div
              className="studio-vignette"
              style={{
                opacity: adjustments.vignette / 100,
              }}
            />

            {isCreamy && (
              <div className="creamy-glow-layer" />
            )}
          </>
        ) : (
          <div className="studio-placeholder">
            <h2>READY?</h2>

            <p>
              {cameraError ||
                "YOUR NEXT MEMORY AWAITS"}
            </p>

            <button onClick={openCamera}>
              START CAMERA
            </button>
          </div>
        )}

        {!fullscreen && (
          <button
            className="studio-expand-button"
            onClick={openFullscreen}
            disabled={capturing}
          >
            ⛶ FULL SCREEN
          </button>
        )}

        {countdown !== null && (
          <div className="studio-countdown">
            {countdown}
          </div>
        )}

        {flashActive && (
          <div className="studio-flash" />
        )}
      </div>
    );
  }

  // ==========================================
  // MAIN CAMERA INTERFACE
  // ==========================================

  return (
    <div className="studio-page">

      {/* NORMAL CAMERA HEADER */}

      <header className="studio-header">
        <button onClick={handleBack}>
          ← BACK
        </button>

        <h2>
          CAM<span>.exe</span> / STUDIO
        </h2>

        <button
          onClick={() => setSettingsOpen(true)}
          disabled={capturing}
        >
          SETTINGS
        </button>
      </header>

      {/* FULLSCREEN CAMERA */}

      {fullscreen ? (
        <div
          className="studio-fullscreen"
          style={{
            "--camera-ratio": currentRatio,
          }}
        >
          <div className="studio-fullscreen-header">

            <button
              onClick={exitFullscreen}
              disabled={capturing}
            >
              × EXIT
            </button>

            <span>
              {mode.toUpperCase()} · {cameraSettings.ratio}
            </span>

            <span>
              {cameraOn ? "● LIVE" : "STANDBY"}
            </span>

          </div>

          {/* LARGE CAMERA PREVIEW */}

          <div
            className="studio-fullscreen-preview"
            onTouchStart={handleSwipeStart}
            onTouchEnd={handleSwipeEnd}
            onTouchCancel={() => {
              swipeRef.current = null;
            }}
            style={{ touchAction: "pan-x" }}
          >
            {renderViewfinder()}
          </div>

          {/* FULLSCREEN CONTROLS */}

          <div className="studio-fullscreen-controls">

            {/* FILTER SELECTION */}

            <select
              className="studio-fullscreen-filter"
              value={selectedFilter}
              disabled={capturing}
              onChange={(event) =>
                setSelectedFilter(event.target.value)
              }
            >
              <option value="None">
                ORIGINAL
              </option>

              {filters.map((filter) => (
                <option
                  key={filter.name}
                  value={filter.name}
                >
                  {filter.name.toUpperCase()}
                </option>
              ))}
            </select>

            {/* ASPECT RATIOS */}

            <div className="studio-fullscreen-ratios">

              {ratioOptions.map((ratio) => (
                <button
                  key={ratio}
                  disabled={capturing}
                  className={
                    cameraSettings.ratio === ratio
                      ? "active"
                      : ""
                  }
                  onClick={() =>
                    updateCameraSetting("ratio", ratio)
                  }
                >
                  {ratio}
                </button>
              ))}

            </div>

            {/* FLASH, TIMER AND MIRROR */}

            <div className="studio-fullscreen-options">

              <button
                disabled={capturing}
                onClick={() =>
                  updateCameraSetting(
                    "flash",
                    !cameraSettings.flash
                  )
                }
              >
                FLASH {cameraSettings.flash ? "ON" : "OFF"}
              </button>

              <button
                disabled={capturing}
                onClick={changeTimer}
              >
                TIMER{" "}
                {cameraSettings.timer === 0
                  ? "OFF"
                  : `${cameraSettings.timer}s`}
              </button>

              <button
                disabled={capturing}
                onClick={() =>
                  updateCameraSetting(
                    "mirror",
                    !cameraSettings.mirror
                  )
                }
              >
                MIRROR {cameraSettings.mirror ? "ON" : "OFF"}
              </button>

            </div>

            {/* PHOTO AND POLAROID */}

            <div className="studio-fullscreen-options">

              <button
                disabled={capturing}
                style={{
                  background:
                    mode === "photo"
                      ? "#dfb5a5"
                      : "#302b28",
                  color:
                    mode === "photo"
                      ? "#24211f"
                      : "white",
                }}
                onClick={() => setMode("photo")}
              >
                PHOTO
              </button>

              <button
                disabled={capturing}
                style={{
                  background:
                    mode === "polaroid"
                      ? "#dfb5a5"
                      : "#302b28",
                  color:
                    mode === "polaroid"
                      ? "#24211f"
                      : "white",
                }}
                onClick={() => setMode("polaroid")}
              >
                POLAROID
              </button>

            </div>

            {/* SHUTTER AND MEMORIES */}

            <div className="studio-fullscreen-actions">

              {renderMemoryButton()}

              <button
                className="studio-fullscreen-shutter"
                onClick={takePhoto}
                disabled={!cameraOn || capturing}
                aria-label="Take photo"
              >
                <span />
              </button>

              <button
                onClick={switchCamera}
                disabled={capturing}
              >
                FLIP CAM
              </button>

            </div>

            {message && (
              <p
                style={{
                  textAlign: "center",
                  fontSize: "12px",
                  color: "#dfb5a5",
                }}
              >
                {message}
              </p>
            )}

          </div>
        </div>
      ) : (

        /* NORMAL CAMERA LAYOUT */

        <div className="studio-layout">

          <div className="studio-camera">

            {/* PHOTO / POLAROID SWITCH */}

            <div className="cam-mode-switch">

              <button
                disabled={capturing}
                className={
                  mode === "photo" ? "active" : ""
                }
                onClick={() => setMode("photo")}
              >
                PHOTO
              </button>

              <button
                disabled={capturing}
                className={
                  mode === "polaroid" ? "active" : ""
                }
                onClick={() => setMode("polaroid")}
              >
                POLAROID
              </button>

            </div>

            <div className="studio-camera-top">

              <span>CAM_001</span>

              <span>
                {cameraOn ? "● LIVE" : "● STANDBY"}
              </span>

            </div>

            {/* LIVE VIEWFINDER */}

            {renderViewfinder()}

            <div className="studio-camera-bottom">

              <span>
                {selectedFilter.toUpperCase()}
              </span>

              <span>
                {cameraSettings.ratio}
              </span>

            </div>

            {/* FILTER CAROUSEL */}

            <div className="studio-filter-section">

              <div className="studio-filter-heading">

                <span>CHOOSE YOUR FILTER</span>

                <span>
                  {filters.length} FILTERS
                </span>

              </div>

              <div className="studio-filter-list">

                {filters.map((filter) => (
                  <button
                    type="button"
                    key={filter.name}
                    disabled={capturing}
                    className={`studio-filter ${
                      selectedFilter === filter.name
                        ? "selected"
                        : ""
                    }`}
                    onClick={() =>
                      setSelectedFilter(filter.name)
                    }
                  >
                    <div
                      className="studio-filter-thumbnail"
                      style={{
                        filter: filter.effect,
                      }}
                    />

                    <span>{filter.name}</span>
                  </button>
                ))}

                <button
                  type="button"
                  disabled={capturing}
                  className={`studio-filter ${
                    selectedFilter === "None"
                      ? "selected"
                      : ""
                  }`}
                  onClick={() =>
                    setSelectedFilter("None")
                  }
                >
                  <div className="studio-filter-thumbnail none-filter" />

                  <span>ORIGINAL</span>
                </button>

              </div>
            </div>

            {/* CAMERA ACTIONS */}

            <div className="studio-actions">

              {renderMemoryButton()}

              <button
                className="studio-small-button"
                disabled={capturing}
                onClick={() => setSettingsOpen(true)}
              >
                SETTINGS
              </button>

              <button
                className="studio-shutter"
                onClick={takePhoto}
                disabled={!cameraOn || capturing}
                title="Take photo"
              >
                <span />
              </button>

              <button
                className="studio-small-button"
                onClick={switchCamera}
                disabled={capturing}
              >
                FLIP CAM
              </button>

            </div>

            {message && (
              <p className="studio-message">
                {message}
              </p>
            )}

            {/* CAPTURED PHOTO PREVIEW */}

            {capturedPhoto && (
              <div className="studio-capture-preview">

                <h3>
                  {mode === "polaroid"
                    ? "YOUR LITTLE MEMORY."
                    : "YOUR MOMENT, CAPTURED."}
                </h3>

                {mode === "polaroid" ? (
                  <>
                    {/* POLAROID PREVIEW */}

                    <div
                      className="polaroid-preview"
                      style={{
                        background:
                          frameColors[polaroidFrame],
                        color:
                          polaroidFrame === "Midnight"
                            ? "white"
                            : "#3d342e",
                      }}
                    >
                      <img
                        src={capturedPhoto}
                        alt="Polaroid photograph"
                      />

                      <div className="polaroid-caption">
                        {caption ||
                          "a little moment in time"}
                      </div>

                      {showDate && (
                        <div className="polaroid-date">
                          {photoDate}
                        </div>
                      )}
                    </div>

                    {/* POLAROID EDITOR */}

                    <div className="polaroid-editor">

                      <h3>
                        PERSONALIZE YOUR POLAROID
                      </h3>

                      <div className="polaroid-frame-options">

                        {Object.keys(frameColors).map(
                          (frame) => (
                            <button
                              key={frame}
                              className={
                                polaroidFrame === frame
                                  ? "active"
                                  : ""
                              }
                              onClick={() =>
                                setPolaroidFrame(frame)
                              }
                            >
                              <span
                                className="polaroid-color-swatch"
                                style={{
                                  background:
                                    frameColors[frame],
                                }}
                              />

                              {frame.toUpperCase()}
                            </button>
                          )
                        )}

                      </div>

                      <label>
                        CAPTION

                        <input
                          type="text"
                          maxLength={80}
                          placeholder="e.g. somewhere in my dreams"
                          value={caption}
                          onChange={(event) =>
                            setCaption(event.target.value)
                          }
                        />
                      </label>

                      <label>
                        DATE

                        <input
                          type="text"
                          maxLength={30}
                          value={photoDate}
                          onChange={(event) =>
                            setPhotoDate(event.target.value)
                          }
                        />
                      </label>

                      <label className="polaroid-date-toggle">

                        <input
                          type="checkbox"
                          checked={showDate}
                          onChange={(event) =>
                            setShowDate(
                              event.target.checked
                            )
                          }
                        />

                        SHOW DATE ON POLAROID

                      </label>

                    </div>

                    <div className="studio-capture-buttons">

                      <button
                        onClick={retakePhoto}
                        disabled={capturing}
                      >
                        RETAKE
                      </button>

                      <button
                        onClick={downloadPolaroid}
                        disabled={capturing}
                      >
                        {capturing
                          ? "PROCESSING..."
                          : "DOWNLOAD POLAROID"}
                      </button>

                    </div>
                  </>
                ) : (
                  <>
                    <img
                      src={capturedPhoto}
                      alt="Captured photo"
                    />

                    <div className="studio-capture-buttons">

                      <button
                        onClick={retakePhoto}
                        disabled={capturing}
                      >
                        RETAKE
                      </button>

                      <button
                        onClick={downloadPhoto}
                        disabled={capturing}
                      >
                        DOWNLOAD PHOTO
                      </button>

                      <button
                        disabled={capturing}
                        onClick={() =>
                          setMode("polaroid")
                        }
                      >
                        MAKE POLAROID
                      </button>

                    </div>
                  </>
                )}

              </div>
            )}

          </div>

          {/* DESKTOP SIDE PANEL */}

          <aside className="studio-side-panel">

            <p className="eyebrow">
              YOUR PERSONAL CAMERA
            </p>

            <h2>MAKE IT YOURS.</h2>

            <p>
              Capture a little nostalgia, customize
              your filters, and turn your favorite
              moments into Polaroids.
            </p>

            <button
              disabled={capturing}
              onClick={() => setSettingsOpen(true)}
            >
              CUSTOMIZE CAMERA
            </button>

            <button
              onClick={openFullscreen}
              disabled={capturing}
            >
              FULL SCREEN CAMERA
            </button>

            <button
              onClick={openMemories}
              disabled={capturing}
            >
              VIEW MEMORIES
            </button>

            {cameraOn && (
              <button
                onClick={closeCamera}
                disabled={capturing}
              >
                TURN OFF CAMERA
              </button>
            )}

          </aside>

        </div>
      )}

      {/* =====================================
          SETTINGS DRAWER
      ====================================== */}

      {settingsOpen && !fullscreen && !memoriesOpen && (
        <div
          className="studio-drawer-backdrop"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="studio-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Camera settings"
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div className="studio-drawer-header">

              <h2>CAMERA SETTINGS</h2>

              <button
                onClick={() =>
                  setSettingsOpen(false)
                }
              >
                CLOSE ×
              </button>

            </div>

            {/* FILTER LAB */}

            <h3>01 / FILTER LAB</h3>

            {[
              ["brightness", 50, 160],
              ["contrast", 50, 160],
              ["saturation", 0, 200],
              ["warmth", 0, 100],
              ["grain", 0, 100],
              ["glow", 0, 100],
              ["vignette", 0, 100],
            ].map(([name, min, max]) => (
              <label
                className="studio-slider"
                key={name}
              >
                <span>
                  {name.toUpperCase()} —{" "}
                  {adjustments[name]}
                </span>

                <input
                  type="range"
                  min={min}
                  max={max}
                  value={adjustments[name]}
                  onChange={(event) =>
                    updateAdjustment(
                      name,
                      Number(event.target.value)
                    )
                  }
                />
              </label>
            ))}

            <button
              className="studio-reset-button"
              onClick={() =>
                setAdjustments({
                  ...defaultAdjustments,
                })
              }
            >
              RESET ADJUSTMENTS
            </button>

            {/* CAMERA CONTROLS */}

            <h3>02 / CAMERA CONTROLS</h3>

            <label className="studio-toggle">
              Mirror Mode

              <input
                type="checkbox"
                checked={cameraSettings.mirror}
                onChange={(event) =>
                  updateCameraSetting(
                    "mirror",
                    event.target.checked
                  )
                }
              />
            </label>

            <label className="studio-toggle">
              Flash

              <input
                type="checkbox"
                checked={cameraSettings.flash}
                onChange={(event) =>
                  updateCameraSetting(
                    "flash",
                    event.target.checked
                  )
                }
              />
            </label>

            <label className="studio-select">
              Countdown

              <select
                value={cameraSettings.timer}
                onChange={(event) =>
                  updateCameraSetting(
                    "timer",
                    Number(event.target.value)
                  )
                }
              >
                <option value={0}>Off</option>
                <option value={3}>3 seconds</option>
                <option value={5}>5 seconds</option>
                <option value={10}>10 seconds</option>
              </select>
            </label>

            {/* ASPECT RATIOS */}

            <label className="studio-select">
              Aspect Ratio

              <select
                value={cameraSettings.ratio}
                onChange={(event) =>
                  updateCameraSetting(
                    "ratio",
                    event.target.value
                  )
                }
              >
                <option value="1:1">
                  1:1 Square
                </option>

                <option value="4:3">
                  4:3 Classic
                </option>

                <option value="3:4">
                  3:4 Portrait
                </option>

                <option value="16:9">
                  16:9 Wide
                </option>

                <option value="9:16">
                  9:16 Vertical
                </option>

                <option value="FULL">
                  FULL Screen
                </option>
              </select>
            </label>

            <p className="studio-note">
              Flash uses a simulated light effect.
              Countdown works when taking photos.
              FULL uses your screen proportions.
            </p>

            {/* CUSTOM FILTER PRESETS */}

            <h3>03 / MY FILTER PRESETS</h3>

            <div className="studio-preset-form">

              <input
                placeholder="Name your filter preset"
                value={presetName}
                onChange={(event) =>
                  setPresetName(event.target.value)
                }
              />

              <button onClick={savePreset}>
                SAVE PRESET
              </button>

            </div>

            <div className="studio-presets">

              {presets.length === 0 && (
                <p>No presets saved yet.</p>
              )}

              {presets.map((preset) => (
                <div
                  className="studio-preset"
                  key={preset.id}
                >
                  <div>
                    <strong>{preset.name}</strong>
                    <small>{preset.filter}</small>
                  </div>

                  <div>

                    <button
                      onClick={() =>
                        applyPreset(preset)
                      }
                    >
                      APPLY
                    </button>

                    <button
                      onClick={() =>
                        deletePreset(preset.id)
                      }
                    >
                      DELETE
                    </button>

                  </div>
                </div>
              ))}

            </div>

          </div>
        </div>
      )}

      {/* =====================================
          NEW MEMORIES 2.0
      ====================================== */}

      {memoriesOpen && renderMemories()}

      {/* HIDDEN HIGH RESOLUTION CAPTURE CANVAS */}

      <canvas
        ref={canvasRef}
        style={{ display: "none" }}
      />

    </div>
  );
}

export default CameraStudio;