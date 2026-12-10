
import { useEffect, useRef, useState } from "react";
import { saveMemory } from "../utils/memoryStorage";
import { enhanceImage } from "../utils/imageProcessor";
import "./PhotoBooth.css";

const frameColors = {
  cream: {
    background: "#f1e4cd",
    text: "#55483c",
  },
  pink: {
    background: "#e9b5b8",
    text: "#432f35",
  },
  midnight: {
    background: "#252321",
    text: "#f5f0e8",
  },
};

const wait = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function PhotoBooth({ onBack }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const cancelledRef = useRef(false);
  const runningRef = useRef(false);
  const exportingRef = useRef(false);
  const startingRef = useRef(false);

  const [cameraOn, setCameraOn] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [countdown, setCountdown] = useState(null);
  const [shooting, setShooting] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [starting, setStarting] = useState(false);

  const [frame, setFrame] = useState("cream");

  const [caption, setCaption] = useState(
    "little moments, big memories"
  );

  const [error, setError] = useState("");

  const selectedFrame = frameColors[frame];

  // CAMERA CLEANUP

  useEffect(() => {
    cancelledRef.current = false;

    return () => {
      cancelledRef.current = true;

      if (streamRef.current) {
        streamRef.current
          .getTracks()
          .forEach((track) => track.stop());

        streamRef.current = null;
      }
    };
  }, []);

  // 01 — HIGH RESOLUTION CAMERA

  async function startCamera() {
    if (startingRef.current || cameraOn) return;

    setError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera access requires a supported browser and secure connection."
      );
      return;
    }

    startingRef.current = true;
    setStarting(true);

    let stream = null;

    try {
      stream =
        await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: {
              ideal: "user",
            },
            width: {
              ideal: 3840,
            },
            height: {
              ideal: 2160,
            },
            frameRate: {
              ideal: 30,
            },
          },
          audio: false,
        });

      if (cancelledRef.current) {
        stream
          .getTracks()
          .forEach((track) => track.stop());

        return;
      }

      streamRef.current
        ?.getTracks()
        .forEach((track) => track.stop());

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;

        await videoRef.current.play();
      }

      if (cancelledRef.current) {
        stream
          .getTracks()
          .forEach((track) => track.stop());

        return;
      }

      setCameraOn(true);

      const settings =
        stream.getVideoTracks()[0]?.getSettings();

      console.log(
        "CAM.exe Photo Booth camera:",
        settings
      );

    } catch (err) {
      console.error(err);

      stream
        ?.getTracks()
        .forEach((track) => track.stop());

      streamRef.current = null;

      if (!cancelledRef.current) {
        setCameraOn(false);

        setError(
          "Camera access failed. Please allow camera permission."
        );
      }
    } finally {
      startingRef.current = false;

      if (!cancelledRef.current) {
        setStarting(false);
      }
    }
  }

  // 02 — HIGH RESOLUTION PHOTO CAPTURE

  function capturePhoto() {
    const video = videoRef.current;

    if (
      !video ||
      !video.videoWidth ||
      !video.videoHeight ||
      video.readyState < 2
    ) {
      throw new Error("Camera is not ready.");
    }

    const canvas =
      document.createElement("canvas");

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Could not capture photo.");
    }

    try {
      // Preserve the original 4:3 booth ratio

      const ratio = 4 / 3;

      let sourceWidth = video.videoWidth;
      let sourceHeight = video.videoHeight;

      if (sourceWidth / sourceHeight > ratio) {
        sourceWidth = sourceHeight * ratio;
      } else {
        sourceHeight = sourceWidth / ratio;
      }

      const sourceX =
        (video.videoWidth - sourceWidth) / 2;

      const sourceY =
        (video.videoHeight - sourceHeight) / 2;

      canvas.width = Math.max(
        1,
        Math.floor(sourceWidth)
      );

      canvas.height = Math.max(
        1,
        Math.floor(sourceHeight)
      );

      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";

      // Mirror selfie image

      context.save();

      context.translate(canvas.width, 0);
      context.scale(-1, 1);

      context.drawImage(
        video,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        canvas.width,
        canvas.height
      );

      context.restore();

      const photo = canvas.toDataURL("image/png");

      if (photo === "data:,") {
        throw new Error("Could not encode photo.");
      }

      return photo;

    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  // 03 — FOUR PHOTO COUNTDOWN

  async function takePhotoStrip() {
    if (
      runningRef.current ||
      exportingRef.current ||
      !cameraOn
    ) {
      return;
    }

    runningRef.current = true;

    setShooting(true);
    setPhotos([]);
    setError("");

    const captured = [];

    try {
      for (let i = 0; i < 4; i++) {
        for (let count = 3; count >= 1; count--) {
          if (cancelledRef.current) return;

          setCountdown(count);

          await wait(1000);
        }

        if (cancelledRef.current) return;

        setCountdown(null);

        const photo = capturePhoto();

        captured.push(photo);

        setPhotos([...captured]);

        await wait(500);
      }

    } catch (err) {
      console.error(err);

      if (!cancelledRef.current) {
        setError(
          "Something went wrong while taking photos."
        );
      }

    } finally {
      runningRef.current = false;

      if (!cancelledRef.current) {
        setCountdown(null);
        setShooting(false);
      }
    }
  }

  // LOAD CAPTURED IMAGE

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();

      image.onload = () => resolve(image);

      image.onerror = () =>
        reject(new Error("Could not load photo."));

      image.src = src;
    });
  }

  // 04 — HIGH RESOLUTION PHOTO STRIP

  async function downloadStrip() {
    if (
      photos.length !== 4 ||
      shooting ||
      exportingRef.current
    ) {
      return;
    }

    exportingRef.current = true;

    setProcessing(true);
    setError("");

    let canvas = null;
    let photoCanvas = null;

    try {
      await wait(50);

      const images = await Promise.all(
        photos.map(loadImage)
      );

      if (cancelledRef.current) return;

      // Calculate strip resolution from source photos.
      // Cap the width to protect mobile memory.

      const availableWidth = Math.min(
        ...images.map((image) =>
          Math.min(
            image.naturalWidth,
            image.naturalHeight * (4 / 3)
          )
        )
      );

      const photoWidth = Math.max(
        1,
        Math.floor(
          Math.min(availableWidth, 1600)
        )
      );

      const photoHeight = Math.round(
        photoWidth * (3 / 4)
      );

      // Preserve original strip proportions

      const scale = photoWidth / 610;

      const padding = Math.round(45 * scale);
      const gap = Math.round(18 * scale);
      const top = Math.round(45 * scale);
      const footer = Math.round(160 * scale);

      const width = photoWidth + padding * 2;

      canvas = document.createElement("canvas");

      canvas.width = width;

      canvas.height =
        top +
        4 * photoHeight +
        3 * gap +
        footer;

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Could not create strip.");
      }

      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";

      // FRAME BACKGROUND

      context.fillStyle =
        selectedFrame.background;

      context.fillRect(
        0,
        0,
        canvas.width,
        canvas.height
      );

      // Temporary canvas for enhancement

      photoCanvas =
        document.createElement("canvas");

      photoCanvas.width = photoWidth;
      photoCanvas.height = photoHeight;

      const photoContext =
        photoCanvas.getContext("2d", {
          willReadFrequently: true,
        });

      if (!photoContext) {
        throw new Error(
          "Could not process photos."
        );
      }

      photoContext.imageSmoothingEnabled = true;
      photoContext.imageSmoothingQuality = "high";

      // 05 — ENHANCE EVERY PHOTO

      for (let i = 0; i < images.length; i++) {
        if (cancelledRef.current) return;

        const image = images[i];

        photoContext.clearRect(
          0,
          0,
          photoWidth,
          photoHeight
        );

        const targetRatio =
          photoWidth / photoHeight;

        let sourceWidth = image.naturalWidth;
        let sourceHeight = image.naturalHeight;

        if (
          sourceWidth / sourceHeight >
          targetRatio
        ) {
          sourceWidth =
            sourceHeight * targetRatio;
        } else {
          sourceHeight =
            sourceWidth / targetRatio;
        }

        photoContext.drawImage(
          image,
          (image.naturalWidth - sourceWidth) / 2,
          (image.naturalHeight - sourceHeight) / 2,
          sourceWidth,
          sourceHeight,
          0,
          0,
          photoWidth,
          photoHeight
        );

        // Automatic quality enhancement

        enhanceImage(photoCanvas, {
          noiseReduction: 0.18,
          sharpness: 0.18,
          lighting: 0.08,
        });

        context.drawImage(
          photoCanvas,
          padding,
          top + i * (photoHeight + gap),
          photoWidth,
          photoHeight
        );

        // Allow browser to respond between photos

        await wait(20);
      }

      if (cancelledRef.current) return;

      // RELEASE TEMPORARY MEMORY

      photoCanvas.width = 0;
      photoCanvas.height = 0;
      photoCanvas = null;

      // 06 — CAPTION

      context.fillStyle = selectedFrame.text;
      context.textAlign = "center";

      context.font =
        `italic ${29 * scale}px Georgia`;

      context.fillText(
        caption.trim().slice(0, 45),
        width / 2,
        canvas.height - 75 * scale,
        width - 70 * scale
      );

      // BRAND TEXT

      context.font =
        `${17 * scale}px monospace`;

      context.globalAlpha = 0.65;

      context.fillText(
        "CAM.exe / PHOTO BOOTH",
        width / 2,
        canvas.height - 35 * scale
      );

      context.globalAlpha = 1;

      // 07 — LOSSLESS PNG EXPORT

      const finalStrip =
        canvas.toDataURL("image/png");

      if (finalStrip === "data:,") {
        throw new Error(
          "Photo strip exceeds canvas limits."
        );
      }

      const link =
        document.createElement("a");

      link.download =
        `CAMexe-PhotoStrip-${Date.now()}.png`;

      link.href = finalStrip;

      document.body.appendChild(link);
      link.click();
      link.remove();

      // 08 — SAVE TO CAMERA ROLL

      try {
        await saveMemory(
          finalStrip,
          "strip",
          caption
        );

      } catch (err) {
        console.error(err);

        if (!cancelledRef.current) {
          setError(
            "Strip downloaded, but could not save to Camera Roll."
          );
        }
      }

    } catch (err) {
      console.error(err);

      if (!cancelledRef.current) {
        setError(
          "Could not prepare the photo strip."
        );
      }

    } finally {
      if (photoCanvas) {
        photoCanvas.width = 0;
        photoCanvas.height = 0;
      }

      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }

      exportingRef.current = false;

      if (!cancelledRef.current) {
        setProcessing(false);
      }
    }
  }

  // PHOTO BOOTH INTERFACE

  return (
    <div className="booth-page">

      <header className="booth-header">
        <button onClick={onBack}>
          ← BACK
        </button>

        <h2>
          CAM<span>.exe</span> / BOOTH
        </h2>

        <span>PHOTO BOOTH / 004</span>
      </header>

      <main className="booth-container">

        <div className="booth-heading">
          <p>FOUR FRAMES. ONE MEMORY.</p>

          <h1>STRIKE A POSE.</h1>

          <p>
            3... 2... 1... your little moment
            is forever.
          </p>
        </div>

        <div className="booth-layout">

          {/* CAMERA PANEL */}

          <section className="booth-camera-card">

            <div className="booth-camera-label">
              <span>CAM_004</span>

              <span>
                {cameraOn
                  ? "● LIVE"
                  : "○ OFFLINE"}
              </span>
            </div>

            <div className="booth-viewfinder">

              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  display: cameraOn
                    ? "block"
                    : "none",
                }}
              />

              {!cameraOn && (
                <div className="booth-placeholder">

                  <h2>READY, CUTIE?</h2>

                  <p>YOUR PHOTO BOOTH AWAITS.</p>

                  <button
                    onClick={startCamera}
                    disabled={starting}
                  >
                    {starting
                      ? "STARTING CAMERA..."
                      : "START CAMERA"}
                  </button>

                </div>
              )}

              {countdown !== null && (
                <div className="booth-countdown">
                  {countdown}
                </div>
              )}

            </div>

            {/* CAPTURE BUTTON */}

            <div className="booth-camera-actions">

              <button
                onClick={takePhotoStrip}
                disabled={
                  !cameraOn ||
                  shooting ||
                  processing
                }
              >
                {shooting
                  ? `CAPTURING ${Math.min(
                      photos.length + 1,
                      4
                    )} / 4`
                  : "TAKE 4 PHOTOS"}
              </button>

            </div>

            {error && (
              <p
                className="booth-error"
                role="alert"
              >
                {error}
              </p>
            )}

            <p className="booth-tip">
              Each photo gets a 3-second countdown.
              Change your pose between shots!
            </p>

          </section>

          {/* PHOTO STRIP EDITOR */}

          <aside className="booth-editor">

            <p className="booth-eyebrow">
              YOUR LITTLE KEEPSAKE
            </p>

            <h2>THE PHOTO STRIP.</h2>

            <div
              className="booth-strip"
              style={{
                background:
                  selectedFrame.background,
                color: selectedFrame.text,
              }}
            >

              {Array.from(
                { length: 4 },
                (_, index) => (
                  <div
                    className="booth-strip-photo"
                    key={index}
                  >
                    {photos[index] ? (
                      <img
                        src={photos[index]}
                        alt={`Captured frame ${
                          index + 1
                        }`}
                      />
                    ) : (
                      <span>
                        FRAME 0{index + 1}
                      </span>
                    )}
                  </div>
                )
              )}

              <div className="booth-strip-caption">
                {caption}
              </div>

              <div className="booth-strip-brand">
                CAM.exe / PHOTO BOOTH
              </div>

            </div>

            {/* FRAME OPTIONS */}

            <h3>CHOOSE YOUR FRAME</h3>

            <div className="booth-frame-options">

              {Object.entries(frameColors).map(
                ([key, option]) => (
                  <button
                    key={key}
                    className={
                      frame === key
                        ? "active"
                        : ""
                    }
                    onClick={() => setFrame(key)}
                    disabled={processing}
                  >
                    <span
                      style={{
                        background:
                          option.background,
                      }}
                    />

                    {key.toUpperCase()}

                  </button>
                )
              )}

            </div>

            {/* CAPTION INPUT */}

            <label className="booth-caption-label">

              YOUR CAPTION

              <input
                type="text"
                maxLength={45}
                value={caption}
                disabled={processing}
                onChange={(event) =>
                  setCaption(event.target.value)
                }
              />

            </label>

            {/* DOWNLOAD */}

            <button
              className="booth-download"
              onClick={downloadStrip}
              disabled={
                photos.length !== 4 ||
                shooting ||
                processing
              }
            >
              {processing
                ? "ENHANCING PHOTO STRIP..."
                : "DOWNLOAD PHOTO STRIP"}
            </button>

            {/* RETAKE */}

            {photos.length > 0 && !shooting && (
              <button
                className="booth-retake"
                onClick={() => setPhotos([])}
                disabled={processing}
              >
                RETAKE STRIP
              </button>
            )}

          </aside>

        </div>

      </main>

    </div>
  );
}

export default PhotoBooth;
