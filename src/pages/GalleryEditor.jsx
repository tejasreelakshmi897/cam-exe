import { useRef, useState } from "react";
import { filters } from "../data/filters";
import { saveMemory } from "../utils/memoryStorage";
import { enhanceImage } from "../utils/imageProcessor";

import "./GalleryEditor.css";

// =====================================
// POLAROID FRAMES
// =====================================

const frames = {
  classic: {
    name: "CLASSIC",
    background: "#ffffff",
    text: "#292521",
  },

  vintage: {
    name: "VINTAGE",
    background: "#f1e4cd",
    text: "#55483c",
  },

  midnight: {
    name: "MIDNIGHT",
    background: "#252321",
    text: "#f5f0e8",
  },
};

// =====================================
// MAIN GALLERY EDITOR
// =====================================

function GalleryEditor({
  onBack,
  initialPhoto = null,
  fromMemories = false,
  onSaved,
}) {
  const fileInputRef = useRef(null);
  const canvasRef = useRef(null);
  const processingRef = useRef(false);

  // PHOTO STATE

  const [photo, setPhoto] = useState(initialPhoto);
  const [mode, setMode] = useState("photo");

  // FILTER STATE

  const [selectedFilter, setSelectedFilter] =
    useState("None");

  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);

  // POLAROID STATE

  const [selectedFrame, setSelectedFrame] =
    useState("classic");

  const [caption, setCaption] =
    useState("a little moment in time");

  const [showDate, setShowDate] = useState(true);

  const [photoDate, setPhotoDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

  // STATUS

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [processing, setProcessing] = useState(false);

  // ACTIVE FILTER

  const activeFilter = filters.find(
    (filter) => filter.name === selectedFilter
  );

  const baseFilter =
    activeFilter?.effect &&
    activeFilter.effect !== "none"
      ? activeFilter.effect
      : "";

  const filterEffect = `
    ${baseFilter}
    brightness(${brightness}%)
    contrast(${contrast}%)
    saturate(${saturation}%)
  `.trim();

  const frame = frames[selectedFrame];

  // =====================================
  // CLEAR STATUS
  // =====================================

  function clearStatus() {
    setError("");
    setSuccess("");
  }

  // =====================================
  // UPLOAD PHOTO
  // =====================================

  function uploadPhoto(event) {
    if (processingRef.current) return;

    const file = event.target.files?.[0];

    event.target.value = "";

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please choose a valid image.");
      return;
    }

    clearStatus();

    const reader = new FileReader();

    reader.onload = () => {
      setPhoto(reader.result);
    };

    reader.onerror = () => {
      setError("Could not read the selected image.");
    };

    reader.readAsDataURL(file);
  }

  // =====================================
  // CHANGE MODE
  // =====================================

  function changeMode(value) {
    if (processingRef.current) return;

    clearStatus();
    setMode(value);
  }

  // =====================================
  // SELECT FILTER
  // =====================================

  function chooseFilter(value) {
    if (processingRef.current) return;

    clearStatus();
    setSelectedFilter(value);
  }

  // =====================================
  // RESET FILTERS
  // =====================================

  function resetFilters() {
    if (processingRef.current) return;

    clearStatus();

    setSelectedFilter("None");
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
  }

  // =====================================
  // RETURN TO PREVIOUS PAGE
  // =====================================

  function handleBack() {
    if (processingRef.current) return;

    onBack?.();
  }

  // =====================================
  // HIGH QUALITY PHOTO EXPORT
  // =====================================

  async function downloadPhoto() {
    if (!photo || processingRef.current) return;

    processingRef.current = true;

    setError("");
    setSuccess("");
    setProcessing(true);

    let sourceCanvas = null;

    try {
      // ALLOW PROCESSING STATUS TO APPEAR

      await new Promise((resolve) =>
        setTimeout(resolve, 50)
      );

      // LOAD ORIGINAL IMAGE

      const image = new Image();

      await new Promise((resolve, reject) => {
        image.onload = resolve;

        image.onerror = () => {
          reject(
            new Error("Could not load the image.")
          );
        };

        image.src = photo;
      });

      if (
        !image.naturalWidth ||
        !image.naturalHeight
      ) {
        throw new Error("Invalid image dimensions.");
      }

      const canvas = canvasRef.current;

      if (!canvas) {
        throw new Error("Canvas not available.");
      }

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Could not prepare image.");
      }

      // =====================================
      // 01 — ORIGINAL RESOLUTION
      // =====================================

      sourceCanvas = document.createElement("canvas");

      sourceCanvas.width = image.naturalWidth;
      sourceCanvas.height = image.naturalHeight;

      const sourceContext = sourceCanvas.getContext(
        "2d",
        {
          willReadFrequently: true,
        }
      );

      if (!sourceContext) {
        throw new Error("Could not process image.");
      }

      sourceContext.imageSmoothingEnabled = true;
      sourceContext.imageSmoothingQuality = "high";

      sourceContext.drawImage(image, 0, 0);

      // =====================================
      // 02 — IMAGE ENHANCEMENT
      // =====================================

      enhanceImage(sourceCanvas, {
        noiseReduction: 0.15,
        sharpness: 0.18,
        lighting: 0.08,
      });

      // =====================================
      // 03 — NORMAL PHOTO
      // =====================================

      if (mode === "photo") {
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";

        context.filter = filterEffect;

        context.drawImage(sourceCanvas, 0, 0);

        context.filter = "none";
      } else {
        // =====================================
        // 04 — HIGH RESOLUTION POLAROID
        // =====================================

        const originalSize = Math.min(
          image.naturalWidth,
          image.naturalHeight
        );

        const imageSize = Math.min(
          originalSize,
          3000
        );

        const scale = imageSize / 770;

        const padding = Math.round(65 * scale);

        const width =
          imageSize + padding * 2;

        const imageTop = padding;

        const bottomSpace = Math.round(
          235 * scale
        );

        canvas.width = width;

        canvas.height =
          imageTop + imageSize + bottomSpace;

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";

        // FRAME BACKGROUND

        context.fillStyle = frame.background;

        context.fillRect(
          0,
          0,
          canvas.width,
          canvas.height
        );

        // CENTER CROP WITHOUT STRETCHING

        const sourceSize = Math.min(
          sourceCanvas.width,
          sourceCanvas.height
        );

        const sourceX =
          (sourceCanvas.width - sourceSize) / 2;

        const sourceY =
          (sourceCanvas.height - sourceSize) / 2;

        context.filter = filterEffect;

        context.drawImage(
          sourceCanvas,
          sourceX,
          sourceY,
          sourceSize,
          sourceSize,
          padding,
          imageTop,
          imageSize,
          imageSize
        );

        context.filter = "none";

        // =====================================
        // 05 — POLAROID CAPTION
        // =====================================

        context.fillStyle = frame.text;
        context.textAlign = "center";

        const captionText = caption.trim();

        if (captionText) {
          context.font =
            `italic ${38 * scale}px Georgia`;

          const maxWidth =
            width - 120 * scale;

          let displayedCaption = captionText;

          if (
            context.measureText(displayedCaption)
              .width > maxWidth
          ) {
            while (
              displayedCaption.length > 1 &&
              context.measureText(
                displayedCaption + "…"
              ).width > maxWidth
            ) {
              displayedCaption =
                displayedCaption.slice(0, -1);
            }

            displayedCaption =
              displayedCaption.trimEnd() + "…";
          }

          context.fillText(
            displayedCaption,
            width / 2,
            imageTop + imageSize + 90 * scale
          );
        }

        // =====================================
        // 06 — POLAROID DATE
        // =====================================

        if (showDate && photoDate) {
          context.font =
            `${22 * scale}px monospace`;

          context.globalAlpha = 0.7;

          context.fillText(
            photoDate,
            width / 2,
            imageTop + imageSize + 145 * scale
          );

          context.globalAlpha = 1;
        }
      }

      // RELEASE TEMPORARY CANVAS

      sourceCanvas.width = 0;
      sourceCanvas.height = 0;
      sourceCanvas = null;

      // =====================================
      // 07 — LOSSLESS PNG EXPORT
      // =====================================

      const finalImage = canvas.toDataURL(
        "image/png"
      );

      if (
        !finalImage ||
        finalImage === "data:,"
      ) {
        throw new Error(
          "Image exceeds canvas limits."
        );
      }

      // =====================================
      // 08 — NORMAL GALLERY DOWNLOAD
      // =====================================

      // If the editor was opened from the home page,
      // retain the original download functionality.

      // If opened from Memories, only save a new
      // memory instead of forcing a download.

      if (!fromMemories) {
        const link = document.createElement("a");

        link.download =
          mode === "polaroid"
            ? `CAMexe-Polaroid-${Date.now()}.png`
            : `CAMexe-Edited-${Date.now()}.png`;

        link.href = finalImage;

        document.body.appendChild(link);

        link.click();
        link.remove();
      }

      // =====================================
      // 09 — SAVE AS A NEW MEMORY
      // =====================================

      try {
        await saveMemory(
          finalImage,
          mode === "polaroid"
            ? "polaroid"
            : "photo",
          mode === "polaroid"
            ? caption
            : "Edited memory"
        );
      } catch (err) {
        console.error(err);

        setError(
          fromMemories
            ? "Could not save the edited copy. Please try again."
            : "Image downloaded, but could not save to Camera Roll."
        );

        return;
      }

      // =====================================
      // 10 — SUCCESS MESSAGE
      // =====================================

      setSuccess(
        fromMemories
          ? "♡ Edited copy saved! Your original memory is safe."
          : "♡ Saved to Memories. Download requested!"
      );

      // NOTIFY CAMERA ROLL

      onSaved?.();

    } catch (err) {
      console.error(err);

      setError(
        "Could not export the image. Try a smaller photo."
      );
    } finally {
      if (sourceCanvas) {
        sourceCanvas.width = 0;
        sourceCanvas.height = 0;
      }

      // RELEASE EXPORT CANVAS MEMORY

      if (canvasRef.current) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
      }

      processingRef.current = false;
      setProcessing(false);
    }
  }

  // =====================================
  // GALLERY EDITOR INTERFACE
  // =====================================

  return (
    <div className="gallery-page">

      {/* HEADER */}

      <header className="gallery-header">

        <button
          onClick={handleBack}
          disabled={processing}
        >
          {fromMemories
            ? "← MEMORIES"
            : "← BACK"}
        </button>

        <h2>
          CAM<span>.exe</span> / GALLERY
        </h2>

        <span>
          {fromMemories
            ? "MEMORY LAB"
            : "PHOTO LAB"}
        </span>

      </header>

      <main className="gallery-container">

        {/* HEADING */}

        <div className="gallery-heading">

          <p>
            {fromMemories
              ? "REIMAGINE A LITTLE MOMENT"
              : "THE DIGITAL DARKROOM / 001"}
          </p>

          <h1>YOUR PHOTOS, REIMAGINED.</h1>

          <p>
            Old memories. New feelings.
            Your favorite filters.
          </p>

          {fromMemories && (
            <div className="gallery-original-note">
              ♡ Your original memory stays untouched.
            </div>
          )}

        </div>

        {/* PHOTO / POLAROID MODE */}

        <div className="gallery-mode-switch">

          <button
            className={
              mode === "photo" ? "active" : ""
            }
            onClick={() => changeMode("photo")}
            disabled={processing}
          >
            PHOTO
          </button>

          <button
            className={
              mode === "polaroid" ? "active" : ""
            }
            onClick={() => changeMode("polaroid")}
            disabled={processing}
          >
            POLAROID
          </button>

        </div>

        {/* WORKSPACE */}

        <div className="gallery-workspace">

          {/* PREVIEW PANEL */}

          <section className="gallery-preview-panel">

            {!photo ? (

              <div className="gallery-upload">

                <span className="gallery-upload-icon">
                  +
                </span>

                <h2>DROP A MEMORY HERE.</h2>

                <p>
                  Upload a photo to start editing.
                </p>

                <button
                  disabled={processing}
                  onClick={() =>
                    fileInputRef.current?.click()
                  }
                >
                  CHOOSE PHOTO
                </button>

              </div>

            ) : mode === "photo" ? (

              <div className="gallery-photo-preview">

                <img
                  src={photo}
                  alt="Photo being edited"
                  draggable={false}
                  style={{
                    filter: filterEffect,
                  }}
                />

              </div>

            ) : (

              <div className="gallery-polaroid-stage">

                <div
                  className="gallery-polaroid"
                  style={{
                    background: frame.background,
                    color: frame.text,
                  }}
                >

                  <div className="gallery-polaroid-image">

                    <img
                      src={photo}
                      alt="Polaroid preview"
                      draggable={false}
                      style={{
                        filter: filterEffect,
                      }}
                    />

                  </div>

                  <div className="gallery-polaroid-caption">
                    {caption || "\u00A0"}
                  </div>

                  {showDate && photoDate && (
                    <div className="gallery-polaroid-date">
                      {photoDate}
                    </div>
                  )}

                </div>

              </div>

            )}

            {/* FILE INPUT */}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={uploadPhoto}
              disabled={processing}
              hidden
            />

            {/* ERROR MESSAGE */}

            {error && (
              <p
                className="gallery-error"
                role="alert"
              >
                {error}
              </p>
            )}

            {/* PROCESSING MESSAGE */}

            {processing && (
              <div
                className="gallery-processing"
                role="status"
              >

                <div className="gallery-spinner" />

                <div>

                  <strong>
                    DEVELOPING YOUR MEMORY...
                  </strong>

                  <p>
                    Enhancing and preserving image quality.
                  </p>

                </div>

              </div>
            )}

            {/* SUCCESS MESSAGE */}

            {success && (
              <div
                className="gallery-success"
                role="status"
              >

                <p>{success}</p>

                {fromMemories && (
                  <button
                    onClick={handleBack}
                    disabled={processing}
                  >
                    RETURN TO MEMORIES →
                  </button>
                )}

              </div>
            )}

            {/* PHOTO ACTIONS */}

            {photo && (
              <div className="gallery-photo-actions">

                <button
                  onClick={() =>
                    fileInputRef.current?.click()
                  }
                  disabled={processing}
                >
                  CHANGE PHOTO
                </button>

                <button
                  onClick={downloadPhoto}
                  disabled={processing}
                >
                  {processing
                    ? "ENHANCING PHOTO..."
                    : fromMemories
                      ? "SAVE AS NEW MEMORY"
                      : mode === "polaroid"
                        ? "SAVE POLAROID"
                        : "SAVE PHOTO"}
                </button>

              </div>
            )}

          </section>

          {/* EDITING CONTROLS */}

          <aside className="gallery-controls">

            <p className="gallery-eyebrow">
              YOUR EDITING DESK
            </p>

            <h2>MAKE IT A MEMORY.</h2>

            {/* FILTER SELECTION */}

            <div className="gallery-control-section">

              <h3>01 / CHOOSE A FILTER</h3>

              <div className="gallery-filter-list">

                <button
                  className={
                    selectedFilter === "None"
                      ? "active"
                      : ""
                  }
                  disabled={processing}
                  onClick={() =>
                    chooseFilter("None")
                  }
                >
                  ORIGINAL
                </button>

                {filters.map((filter) => (

                  <button
                    key={filter.name}
                    className={
                      selectedFilter === filter.name
                        ? "active"
                        : ""
                    }
                    disabled={processing}
                    onClick={() =>
                      chooseFilter(filter.name)
                    }
                  >
                    {filter.name}
                  </button>

                ))}

              </div>

            </div>

            {/* BRIGHTNESS CONTRAST SATURATION */}

            <div className="gallery-control-section">

              <h3>02 / FINE TUNE</h3>

              {[
                [
                  "BRIGHTNESS",
                  brightness,
                  setBrightness,
                ],
                [
                  "CONTRAST",
                  contrast,
                  setContrast,
                ],
                [
                  "SATURATION",
                  saturation,
                  setSaturation,
                ],
              ].map(([label, value, setter]) => (

                <label
                  className="gallery-slider"
                  key={label}
                >

                  <span>
                    {label} — {value}%
                  </span>

                  <input
                    type="range"
                    min="0"
                    max="200"
                    value={value}
                    disabled={processing}
                    onChange={(event) => {
                      clearStatus();

                      setter(
                        Number(event.target.value)
                      );
                    }}
                  />

                </label>

              ))}

            </div>

            {/* POLAROID SETTINGS */}

            {mode === "polaroid" && (

              <div className="gallery-control-section">

                <h3>03 / POLAROID STUDIO</h3>

                <p className="gallery-field-label">
                  CHOOSE YOUR FRAME
                </p>

                <div className="gallery-frame-options">

                  {Object.entries(frames).map(
                    ([key, option]) => (

                      <button
                        key={key}
                        className={
                          selectedFrame === key
                            ? "active"
                            : ""
                        }
                        disabled={processing}
                        onClick={() => {
                          clearStatus();
                          setSelectedFrame(key);
                        }}
                      >

                        <span
                          className="gallery-frame-swatch"
                          style={{
                            background:
                              option.background,
                          }}
                        />

                        {option.name}

                      </button>

                    )
                  )}

                </div>

                {/* CAPTION */}

                <label className="gallery-text-field">

                  YOUR CAPTION

                  <input
                    type="text"
                    maxLength={80}
                    value={caption}
                    disabled={processing}
                    onChange={(event) => {
                      clearStatus();
                      setCaption(event.target.value);
                    }}
                    placeholder="write a little memory..."
                  />

                </label>

                {/* DATE */}

                <label className="gallery-text-field">

                  PHOTO DATE

                  <input
                    type="date"
                    value={photoDate}
                    disabled={processing}
                    onChange={(event) => {
                      clearStatus();
                      setPhotoDate(event.target.value);
                    }}
                  />

                </label>

                <label className="gallery-date-toggle">

                  <input
                    type="checkbox"
                    checked={showDate}
                    disabled={processing}
                    onChange={(event) => {
                      clearStatus();

                      setShowDate(
                        event.target.checked
                      );
                    }}
                  />

                  SHOW DATE ON POLAROID

                </label>

              </div>

            )}

            {/* RESET BUTTON */}

            <button
              className="gallery-reset"
              onClick={resetFilters}
              disabled={processing}
            >
              RESET FILTERS
            </button>

          </aside>

        </div>

      </main>

      {/* HIGH RESOLUTION EXPORT CANVAS */}

      <canvas ref={canvasRef} hidden />

    </div>
  );
}

export default GalleryEditor;