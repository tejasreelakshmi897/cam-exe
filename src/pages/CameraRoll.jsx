import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import GalleryEditor from "./GalleryEditor";

import {
  getMemories,
  deleteMemory,
  updateMemory,
} from "../utils/memoryStorage";

import "./CameraRoll.css";

const categories = [
  { name: "ALL", value: "all" },
  { name: "PHOTOS", value: "photo" },
  { name: "VIDEOS", value: "video" },
  { name: "POLAROIDS", value: "polaroid" },
  { name: "STRIPS", value: "strip" },
  { name: "FAVORITES", value: "favorites" },
];

// DATE HELPERS

function formatDate(date) {
  return new Date(date).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDuration(duration) {
  const total = Math.max(
    0,
    Math.floor(Number(duration) || 0)
  );

  return (
    String(Math.floor(total / 60)).padStart(2, "0") +
    ":" +
    String(total % 60).padStart(2, "0")
  );
}

function getDateGroup(date) {
  const memoryDate = new Date(date);
  const today = new Date();
  const yesterday = new Date();

  yesterday.setDate(today.getDate() - 1);

  if (
    memoryDate.toDateString() === today.toDateString()
  ) {
    return "TODAY";
  }

  if (
    memoryDate.toDateString() === yesterday.toDateString()
  ) {
    return "YESTERDAY";
  }

  return formatDate(date).toUpperCase();
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// FILE HELPERS

function getExtension(memory) {
  if (memory.type !== "video") {
    const mime = memory.image?.match(
      /^data:image\/([^;,]+)/
    )?.[1];

    if (mime === "jpeg") return "jpg";
    if (mime === "webp") return "webp";

    return "png";
  }

  return (
    memory.mimeType ||
    memory.video?.type ||
    ""
  ).includes("mp4")
    ? "mp4"
    : "webm";
}

function getFilename(memory) {
  return (
    `CAMexe-${memory.type}-${memory.id}.` +
    getExtension(memory)
  );
}

async function getMemoryBlob(memory) {
  if (memory.type === "video") {
    if (!(memory.video instanceof Blob)) {
      throw new Error("Video unavailable.");
    }

    return memory.video;
  }

  if (!memory.image) {
    throw new Error("Image unavailable.");
  }

  const response = await fetch(memory.image);

  if (!response.ok) {
    throw new Error("Unable to read image.");
  }

  return response.blob();
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);

  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30000);
}

// VIDEO PLAYER

function VideoPlayer({ blob }) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!(blob instanceof Blob)) {
      setUrl("");
      return;
    }

    const videoURL = URL.createObjectURL(blob);

    setUrl(videoURL);

    return () => {
      URL.revokeObjectURL(videoURL);
    };
  }, [blob]);

  if (!url) {
    return <p>Video unavailable.</p>;
  }

  return (
    <video
      className="memory-video-player"
      src={url}
      controls
      playsInline
      preload="metadata"
    />
  );
}

// MEMORY THUMBNAIL

function MemoryThumbnail({ memory }) {
  return (
    <>
      {memory.image ? (
        <img
          src={memory.image}
          alt={memory.caption || "Memory"}
          loading="lazy"
          draggable={false}
        />
      ) : (
        <div className="memory-video-placeholder">
          {memory.type === "video" ? "▶" : "♡"}
        </div>
      )}

      {memory.type === "video" && (
        <>
          <span className="memory-play-icon">
            ▶
          </span>

          <span className="memory-duration">
            {formatDuration(memory.duration)}
          </span>
        </>
      )}

      {memory.favorite && (
        <span className="memory-favorite-icon">
          ♥
        </span>
      )}

      {memory.type === "polaroid" && (
        <span className="memory-type-label">
          POLAROID
        </span>
      )}

      {memory.type === "strip" && (
        <span className="memory-type-label">
          STRIP
        </span>
      )}
    </>
  );
}

// INTERACTIVE ZOOMABLE IMAGE

function ZoomableImage({ memory, onSwipe }) {
  const containerRef = useRef(null);
  const imageRef = useRef(null);

  const gestureRef = useRef(null);
  const lastTapRef = useRef(null);

  const transformRef = useRef({
    scale: 1,
    x: 0,
    y: 0,
  });

  const [transform, setTransform] = useState({
    scale: 1,
    x: 0,
    y: 0,
  });

  function applyTransform(scale, x, y) {
    scale = clamp(scale, 1, 4);

    const container = containerRef.current;
    const image = imageRef.current;

    let maxX = 0;
    let maxY = 0;

    if (
      container &&
      image &&
      image.naturalWidth &&
      image.naturalHeight
    ) {
      const width = container.clientWidth;
      const height = container.clientHeight;

      const fit = Math.min(
        width / image.naturalWidth,
        height / image.naturalHeight
      );

      const fittedWidth =
        image.naturalWidth * fit;

      const fittedHeight =
        image.naturalHeight * fit;

      maxX = Math.max(
        0,
        (fittedWidth * scale - width) / 2
      );

      maxY = Math.max(
        0,
        (fittedHeight * scale - height) / 2
      );
    }

    const next = {
      scale,
      x: scale === 1 ? 0 : clamp(x, -maxX, maxX),
      y: scale === 1 ? 0 : clamp(y, -maxY, maxY),
    };

    transformRef.current = next;
    setTransform(next);
  }

  function resetZoom() {
    applyTransform(1, 0, 0);
  }

  function toggleZoom() {
    if (transformRef.current.scale > 1) {
      resetZoom();
    } else {
      applyTransform(2.5, 0, 0);
    }
  }

  function getDistance(touches) {
    return Math.hypot(
      touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY
    );
  }

  function handleTouchStart(event) {
    const touches = event.touches;
    const current = transformRef.current;

    if (touches.length === 2) {
      lastTapRef.current = null;

      gestureRef.current = {
        type: "pinch",
        distance: getDistance(touches),
        scale: current.scale,
        x: current.x,
        y: current.y,
      };

      return;
    }

    if (touches.length === 1) {
      gestureRef.current = {
        type: "single",
        startX: touches[0].clientX,
        startY: touches[0].clientY,
        x: current.x,
        y: current.y,
        scale: current.scale,
        moved: false,
      };
    }
  }

  function handleTouchMove(event) {
    const gesture = gestureRef.current;
    const touches = event.touches;

    if (!gesture) return;

    if (
      touches.length === 2 &&
      gesture.type === "pinch"
    ) {
      const distance = getDistance(touches);

      const scale =
        gesture.scale *
        (distance / Math.max(gesture.distance, 1));

      applyTransform(
        scale,
        gesture.x,
        gesture.y
      );

      return;
    }

    if (
      touches.length === 1 &&
      gesture.type === "single"
    ) {
      const dx =
        touches[0].clientX - gesture.startX;

      const dy =
        touches[0].clientY - gesture.startY;

      if (Math.hypot(dx, dy) > 8) {
        gesture.moved = true;
      }

      if (gesture.scale > 1) {
        applyTransform(
          gesture.scale,
          gesture.x + dx,
          gesture.y + dy
        );
      }
    }
  }

  function handleTouchEnd(event) {
    const gesture = gestureRef.current;

    if (!gesture) return;

    if (gesture.type === "pinch") {
      if (event.touches.length === 0) {
        gestureRef.current = null;
      }

      return;
    }

    if (event.touches.length > 0) return;

    gestureRef.current = null;

    const end = event.changedTouches[0];

    if (!end) return;

    const dx = end.clientX - gesture.startX;
    const dy = end.clientY - gesture.startY;

    // SWIPE BETWEEN MEMORIES

    if (
      gesture.scale === 1 &&
      Math.abs(dx) > 55 &&
      Math.abs(dx) > Math.abs(dy) * 1.4
    ) {
      lastTapRef.current = null;

      onSwipe(dx < 0 ? 1 : -1);

      return;
    }

    // DOUBLE TAP TO ZOOM

    if (
      !gesture.moved &&
      Math.hypot(dx, dy) < 12
    ) {
      const now = Date.now();
      const previous = lastTapRef.current;

      if (
        previous &&
        now - previous.time < 300 &&
        Math.hypot(
          end.clientX - previous.x,
          end.clientY - previous.y
        ) < 30
      ) {
        toggleZoom();
        lastTapRef.current = null;
      } else {
        lastTapRef.current = {
          time: now,
          x: end.clientX,
          y: end.clientY,
        };
      }
    } else {
      lastTapRef.current = null;
    }
  }

  // DESKTOP IMAGE DRAGGING

  function handlePointerDown(event) {
    if (
      event.pointerType !== "mouse" ||
      transformRef.current.scale === 1
    ) {
      return;
    }

    event.currentTarget.setPointerCapture(
      event.pointerId
    );

    gestureRef.current = {
      type: "mouse",
      startX: event.clientX,
      startY: event.clientY,
      x: transformRef.current.x,
      y: transformRef.current.y,
      scale: transformRef.current.scale,
    };
  }

  function handlePointerMove(event) {
    const gesture = gestureRef.current;

    if (gesture?.type !== "mouse") return;

    applyTransform(
      gesture.scale,
      gesture.x + event.clientX - gesture.startX,
      gesture.y + event.clientY - gesture.startY
    );
  }

  return (
    <div
      ref={containerRef}
      className={`memory-zoom-area ${
        transform.scale > 1 ? "zoomed" : ""
      }`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => {
        gestureRef.current = null;
        lastTapRef.current = null;
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => {
        if (gestureRef.current?.type === "mouse") {
          gestureRef.current = null;
        }
      }}
      onPointerCancel={() => {
        gestureRef.current = null;
      }}
      onDoubleClick={toggleZoom}
    >
      <img
        ref={imageRef}
        src={memory.image}
        alt={memory.caption || "Captured memory"}
        draggable={false}
        className="memory-zoom-image"
        style={{
          transform: `translate3d(
            ${transform.x}px,
            ${transform.y}px,
            0
          ) scale(${transform.scale})`,
        }}
      />

      {transform.scale > 1 && (
        <button
          className="memory-zoom-reset"
          onClick={resetZoom}
          onTouchStart={(event) =>
            event.stopPropagation()
          }
          onTouchEnd={(event) =>
            event.stopPropagation()
          }
          onPointerDown={(event) =>
            event.stopPropagation()
          }
          onDoubleClick={(event) =>
            event.stopPropagation()
          }
        >
          {transform.scale.toFixed(1)}× · RESET
        </button>
      )}
    </div>
  );
}

// =====================================
// MAIN CAMERA ROLL
// =====================================

function CameraRoll({
  onBack,
  embedded = false,
  onMemoriesChange,
}) {
  const [memories, setMemories] = useState([]);
  const [category, setCategory] = useState("all");
  const [selectedId, setSelectedId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  // DIRECT PHOTO EDITING

  const [editingMemory, setEditingMemory] =
    useState(null);

  const editorSavedRef = useRef(false);
  const closingEditorRef = useRef(false);

  // MULTIPLE SELECTION

  const [selectionMode, setSelectionMode] =
    useState(false);

  const [selectedIds, setSelectedIds] =
    useState([]);

  const [zipProgress, setZipProgress] =
    useState(null);

  const [notice, setNotice] = useState("");

  const filmstripRef = useRef(null);
  const busyRef = useRef(false);

  // LOAD SAVED MEMORIES

  useEffect(() => {
    let cancelled = false;

    async function loadMemories() {
      try {
        setLoading(true);

        const data = await getMemories();

        if (!cancelled) {
          setMemories(data);
        }
      } catch (err) {
        console.error(err);

        if (!cancelled) {
          setError("Could not load your memories.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadMemories();

    return () => {
      cancelled = true;
    };
  }, []);

  // CLEAR TEMPORARY NOTIFICATIONS

  useEffect(() => {
    if (!notice) return;

    const timer = setTimeout(() => {
      setNotice("");
    }, 3500);

    return () => clearTimeout(timer);
  }, [notice]);

  // FILTER MEMORIES

  const filteredMemories = memories.filter((memory) => {
    const categoryMatch =
      category === "all" ||
      (category === "favorites"
        ? memory.favorite
        : memory.type === category);

    const searchText = search.trim().toLowerCase();

    const searchMatch =
      !searchText ||
      `${memory.caption || ""} ${memory.type} ${formatDate(
        memory.createdAt
      )} ${getDateGroup(memory.createdAt)}`
        .toLowerCase()
        .includes(searchText);

    return categoryMatch && searchMatch;
  });

  // GROUP BY DATE

  const groupedMemories = filteredMemories.reduce(
    (groups, memory) => {
      const date = getDateGroup(memory.createdAt);

      if (!groups[date]) {
        groups[date] = [];
      }

      groups[date].push(memory);

      return groups;
    },
    {}
  );

  const selectedMemory =
    memories.find((memory) => memory.id === selectedId) ||
    null;

  const selectedIndex = filteredMemories.findIndex(
    (memory) => memory.id === selectedId
  );

  const selectedMemories = memories.filter(
    (memory) => selectedIds.includes(memory.id)
  );

  const favoriteCount = memories.filter(
    (memory) => memory.favorite
  ).length;

  const videoCount = memories.filter(
    (memory) => memory.type === "video"
  ).length;

  // =====================================
  // DIRECT EDITING FROM MEMORIES
  // =====================================

  function editMemory(memory) {
    if (
      busyRef.current ||
      !memory ||
      memory.type === "video" ||
      !memory.image
    ) {
      return;
    }

    editorSavedRef.current = false;

    setError("");
    setNotice("");
    setSelectedId(null);
    setEditingMemory(memory);
  }

  function handleEditorSaved() {
    editorSavedRef.current = true;
  }

  async function closeEditor() {
    if (closingEditorRef.current) return;

    closingEditorRef.current = true;

    try {
      const updatedMemories = await getMemories();

      setMemories(updatedMemories);

      if (editorSavedRef.current) {
        // Show the new copy even if the original
        // was opened through a different category.

        setCategory("all");
        setSearch("");
        setSelectedIds([]);
        setSelectionMode(false);

        setNotice("♡ Edited memory saved!");
      }

      onMemoriesChange?.();
    } catch (err) {
      console.error(err);

      setError("Could not refresh your memories.");
    } finally {
      setEditingMemory(null);

      editorSavedRef.current = false;
      closingEditorRef.current = false;
    }
  }

  // MULTI-SELECTION CONTROLS

  function startSelection() {
    setSelectionMode(true);
    setSelectedIds([]);
    setError("");
  }

  function cancelSelection() {
    if (busyRef.current) return;

    setSelectionMode(false);
    setSelectedIds([]);
    setError("");
  }

  function toggleSelection(id) {
    if (busyRef.current) return;

    setSelectedIds((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id]
    );
  }

  function selectAll() {
    if (busyRef.current) return;

    setSelectedIds(
      filteredMemories.map((memory) => memory.id)
    );
  }

  function deselectAll() {
    if (busyRef.current) return;

    setSelectedIds([]);
  }

  // OPEN / CLOSE MEMORY

  function openMemory(memory) {
    if (busyRef.current) return;

    if (selectionMode) {
      toggleSelection(memory.id);
      return;
    }

    setError("");
    setSelectedId(memory.id);
  }

  function closeMemory() {
    if (busyRef.current) return;

    setSelectedId(null);
    setError("");
  }

  // PREVIOUS / NEXT

  function moveMemory(direction) {
    if (busyRef.current) return;

    const nextIndex = selectedIndex + direction;

    if (
      nextIndex >= 0 &&
      nextIndex < filteredMemories.length
    ) {
      setError("");
      setSelectedId(filteredMemories[nextIndex].id);
    }
  }

  // KEEP ACTIVE THUMBNAIL VISIBLE

  useEffect(() => {
    const activeThumbnail =
      filmstripRef.current?.querySelector(".active");

    activeThumbnail?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [selectedId]);

  // KEYBOARD NAVIGATION

  useEffect(() => {
    function handleKeyDown(event) {
      if (busyRef.current || editingMemory) return;

      if (event.key === "Escape") {
        if (selectedId !== null) {
          setSelectedId(null);
          setError("");
        } else if (selectionMode) {
          setSelectionMode(false);
          setSelectedIds([]);
        }

        return;
      }

      if (selectedId === null) return;

      if (
        event.target instanceof HTMLVideoElement
      ) {
        return;
      }

      if (
        event.key === "ArrowRight" &&
        selectedIndex < filteredMemories.length - 1
      ) {
        setSelectedId(
          filteredMemories[selectedIndex + 1].id
        );
      }

      if (
        event.key === "ArrowLeft" &&
        selectedIndex > 0
      ) {
        setSelectedId(
          filteredMemories[selectedIndex - 1].id
        );
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, [
    selectedId,
    selectedIndex,
    filteredMemories,
    selectionMode,
    editingMemory,
  ]);

  // PREVENT BACKGROUND SCROLL

  useEffect(() => {
    if (
      !embedded &&
      selectedId === null &&
      !editingMemory
    ) {
      return;
    }

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow =
        previousOverflow;
    };
  }, [embedded, selectedId, editingMemory]);

  // FAVORITES

  async function toggleFavorite(memory) {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      const updatedMemory = {
        ...memory,
        favorite: !memory.favorite,
      };

      await updateMemory(updatedMemory);

      setMemories((previous) =>
        previous.map((item) =>
          item.id === memory.id
            ? updatedMemory
            : item
        )
      );

      if (
        category === "favorites" &&
        !updatedMemory.favorite
      ) {
        setSelectedId(null);
      }

      setNotice(
        updatedMemory.favorite
          ? "♡ Added to favorites"
          : "Removed from favorites"
      );

      onMemoriesChange?.();
    } catch (err) {
      console.error(err);
      setError("Could not update favorite.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // DELETE SINGLE MEMORY

  async function removeMemory(memory) {
    if (busyRef.current) return;

    const confirmed = window.confirm(
      "Permanently delete this memory from CAM.exe?"
    );

    if (!confirmed) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      await deleteMemory(memory.id);

      setMemories((previous) =>
        previous.filter(
          (item) => item.id !== memory.id
        )
      );

      setSelectedIds((previous) =>
        previous.filter((id) => id !== memory.id)
      );

      const nextMemory =
        filteredMemories[selectedIndex + 1] ||
        filteredMemories[selectedIndex - 1];

      setSelectedId(nextMemory?.id ?? null);

      setNotice("Memory deleted.");

      onMemoriesChange?.();
    } catch (err) {
      console.error(err);
      setError("Could not delete memory.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // DOWNLOAD SINGLE MEMORY

  async function downloadMemory(memory) {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      const blob = await getMemoryBlob(memory);

      downloadBlob(
        blob,
        getFilename(memory)
      );

      setNotice("♡ Download requested");
    } catch (err) {
      console.error(err);
      setError("Could not download this memory.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // DOWNLOAD SELECTED AS ZIP

  async function downloadSelected() {
    if (
      busyRef.current ||
      selectedMemories.length === 0
    ) {
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError("");
    setZipProgress(0);

    try {
      const zip = new JSZip();

      for (const memory of selectedMemories) {
        const blob = await getMemoryBlob(memory);

        zip.file(
          getFilename(memory),
          blob
        );
      }

      const zipBlob = await zip.generateAsync(
        {
          type: "blob",
          compression: "STORE",
        },
        (metadata) => {
          setZipProgress(
            Math.round(metadata.percent)
          );
        }
      );

      downloadBlob(
        zipBlob,
        `CAMexe-Memories-${Date.now()}.zip`
      );

      setNotice(
        `♡ ${selectedMemories.length} memories exported`
      );

      setSelectionMode(false);
      setSelectedIds([]);
    } catch (err) {
      console.error(err);

      setError(
        "Could not create ZIP. Try selecting fewer memories."
      );
    } finally {
      setZipProgress(null);
      busyRef.current = false;
      setBusy(false);
    }
  }

  // SHARE SINGLE OR MULTIPLE MEMORIES

  async function shareMemories(items) {
    if (
      busyRef.current ||
      items.length === 0
    ) {
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      const files = [];

      for (const memory of items) {
        const blob = await getMemoryBlob(memory);

        files.push(
          new File(
            [blob],
            getFilename(memory),
            { type: blob.type }
          )
        );
      }

      if (
        navigator.share &&
        navigator.canShare?.({ files })
      ) {
        await navigator.share({
          files,
          title: "CAM.exe Memories",
        });
      } else {
        setError(
          "Direct sharing is unavailable on this device. Use SAVE or DOWNLOAD ZIP instead."
        );
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        console.error(err);

        setError(
          "Unable to share. Download the memories and share them from your phone."
        );
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // DELETE SELECTED MEMORIES

  async function deleteSelected() {
    if (
      busyRef.current ||
      selectedMemories.length === 0
    ) {
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete ${selectedMemories.length} selected memories?`
    );

    if (!confirmed) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    const deletedIds = [];

    try {
      for (const memory of selectedMemories) {
        await deleteMemory(memory.id);

        deletedIds.push(memory.id);
      }

      setNotice(
        `${deletedIds.length} memories deleted.`
      );
    } catch (err) {
      console.error(err);

      setError(
        "Some memories could not be deleted."
      );
    } finally {
      setMemories((previous) =>
        previous.filter(
          (item) => !deletedIds.includes(item.id)
        )
      );

      setSelectedIds((previous) =>
        previous.filter(
          (id) => !deletedIds.includes(id)
        )
      );

      if (
        deletedIds.length === selectedMemories.length
      ) {
        setSelectionMode(false);
      }

      if (deletedIds.length > 0) {
        onMemoriesChange?.();
      }

      busyRef.current = false;
      setBusy(false);
    }
  }

  // CHANGE CATEGORY

  function changeCategory(value) {
    if (busyRef.current) return;

    setCategory(value);
    setSelectedId(null);
    setSelectedIds([]);
    setError("");
  }

  // =====================================
  // OPEN GALLERY EDITOR
  // =====================================

  if (editingMemory) {
    return (
      <div className="memory-editor-overlay">
        <GalleryEditor
          key={editingMemory.id}
          initialPhoto={editingMemory.image}
          fromMemories={true}
          onBack={closeEditor}
          onSaved={handleEditorSaved}
        />
      </div>
    );
  }

  // =====================================
  // MAIN MEMORIES INTERFACE
  // =====================================

  return (
    <div
      className={`roll-page memories-page ${
        embedded ? "memories-embedded" : ""
      } ${selectionMode ? "selection-active" : ""}`}
    >
      {/* HEADER */}

      <header className="memories-header">
        <button
          disabled={busy}
          onClick={
            selectionMode
              ? cancelSelection
              : onBack
          }
        >
          {selectionMode
            ? "× CANCEL"
            : embedded
              ? "← CAMERA"
              : "← BACK"}
        </button>

        <h2>
          CAM<span>.exe</span>
        </h2>

        <button
          className="memories-select-button"
          disabled={busy || memories.length === 0}
          onClick={
            selectionMode
              ? cancelSelection
              : startSelection
          }
        >
          {selectionMode ? "DONE" : "SELECT"}
        </button>
      </header>

      {/* MAIN GALLERY */}

      <main className="memories-container">

        <div className="memories-heading">
          <p>THE LITTLE THINGS WE KEEP</p>

          <h1>Memories.</h1>

          <span>
            Some moments deserve to stay forever.
          </span>
        </div>

        {/* COUNTS */}

        <div className="memories-stats">
          <div>
            <strong>{memories.length}</strong>
            <span>MEMORIES</span>
          </div>

          <div>
            <strong>{videoCount}</strong>
            <span>VIDEOS</span>
          </div>

          <div>
            <strong>{favoriteCount}</strong>
            <span>FAVORITES</span>
          </div>
        </div>

        {/* SEARCH */}

        <div className="memories-search">
          <span>⌕</span>

          <input
            type="search"
            placeholder="Find a little memory..."
            value={search}
            disabled={busy}
            onChange={(event) => {
              setSearch(event.target.value);
              setSelectedIds([]);
            }}
          />
        </div>

        {/* CATEGORY TABS */}

        <div className="memories-categories">
          {categories.map((item) => (
            <button
              key={item.value}
              disabled={busy}
              className={
                category === item.value
                  ? "active"
                  : ""
              }
              onClick={() =>
                changeCategory(item.value)
              }
            >
              {item.name}
            </button>
          ))}
        </div>

        {/* SELECTION TOOLBAR */}

        {selectionMode && (
          <div className="memories-selection-toolbar">
            <strong>
              {selectedIds.length} SELECTED
            </strong>

            <div>
              <button
                disabled={busy}
                onClick={selectAll}
              >
                SELECT ALL
              </button>

              <button
                disabled={busy}
                onClick={deselectAll}
              >
                CLEAR
              </button>
            </div>
          </div>
        )}

        {error && !selectedMemory && (
          <p className="memories-error" role="alert">
            {error}
          </p>
        )}

        {/* GALLERY GRID */}

        {loading ? (
          <div className="memories-empty">
            <span>♡</span>

            <h2>Finding your memories...</h2>
          </div>
        ) : filteredMemories.length === 0 ? (
          <div className="memories-empty">
            <span>♡</span>

            <h2>Nothing here yet.</h2>

            <p>
              Your little moments will live here.
            </p>

            <button onClick={onBack}>
              MAKE A MEMORY
            </button>
          </div>
        ) : (
          <div className="memories-scroll">

            {Object.entries(groupedMemories).map(
              ([date, items]) => (
                <section
                  className="memories-date-section"
                  key={date}
                >
                  <div className="memories-date-header">
                    <h3>{date}</h3>

                    <span>
                      {items.length}{" "}
                      {items.length === 1
                        ? "MOMENT"
                        : "MOMENTS"}
                    </span>
                  </div>

                  <div className="memories-grid">

                    {items.map((memory) => {
                      const isSelected =
                        selectedIds.includes(memory.id);

                      return (
                        <button
                          key={memory.id}
                          disabled={busy}
                          className={`memory-tile ${
                            isSelected
                              ? "memory-selected"
                              : ""
                          }`}
                          onClick={() =>
                            openMemory(memory)
                          }
                          aria-label={
                            selectionMode
                              ? "Select memory"
                              : "Open memory"
                          }
                          aria-pressed={
                            selectionMode
                              ? isSelected
                              : undefined
                          }
                        >
                          <MemoryThumbnail
                            memory={memory}
                          />

                          {selectionMode && (
                            <span
                              className={`memory-selection-check ${
                                isSelected
                                  ? "checked"
                                  : ""
                              }`}
                            >
                              {isSelected ? "✓" : ""}
                            </span>
                          )}
                        </button>
                      );
                    })}

                  </div>
                </section>
              )
            )}

            <footer className="memories-footer">
              COLLECT MOMENTS, NOT THINGS.
            </footer>

          </div>
        )}
      </main>

      {/* MULTI-SELECTION BOTTOM ACTION BAR */}

      {selectionMode && (
        <div className="memories-bulk-bar">

          {zipProgress !== null && (
            <div className="memory-zip-progress">
              <span>
                PACKAGING MEMORIES · {zipProgress}%
              </span>

              <progress
                max={100}
                value={zipProgress}
              />
            </div>
          )}

          <div className="memories-bulk-actions">

            <button
              disabled={
                busy || selectedIds.length === 0
              }
              onClick={() =>
                shareMemories(selectedMemories)
              }
            >
              <span>↗</span>
              SHARE
            </button>

            <button
              disabled={
                busy || selectedIds.length === 0
              }
              onClick={downloadSelected}
            >
              <span>↓</span>

              {zipProgress !== null
                ? "PACKAGING..."
                : "DOWNLOAD ZIP"}
            </button>

            <button
              className="memory-delete-button"
              disabled={
                busy || selectedIds.length === 0
              }
              onClick={deleteSelected}
            >
              <span>×</span>
              DELETE
            </button>

          </div>
        </div>
      )}

      {/* FULLSCREEN MEMORY VIEWER */}

      {selectedMemory && (
        <div
          className="memory-viewer"
          role="dialog"
          aria-modal="true"
          aria-label="Memory viewer"
        >
          {/* VIEWER HEADER */}

          <header className="memory-viewer-header">

            <button
              disabled={busy}
              onClick={closeMemory}
            >
              ← MEMORIES
            </button>

            <div>
              <strong>
                {formatDate(
                  selectedMemory.createdAt
                )}
              </strong>

              <span>
                {new Date(
                  selectedMemory.createdAt
                ).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>

            <button
              disabled={busy}
              onClick={() =>
                toggleFavorite(selectedMemory)
              }
              aria-label="Toggle favorite"
              className={
                selectedMemory.favorite
                  ? "memory-heart active"
                  : "memory-heart"
              }
            >
              {selectedMemory.favorite ? "♥" : "♡"}
            </button>

          </header>

          {/* FULLSCREEN IMAGE / VIDEO */}

          <div className="memory-viewer-media">

            {selectedMemory.type === "video" ? (
              <VideoPlayer
                key={selectedMemory.id}
                blob={selectedMemory.video}
              />
            ) : (
              <ZoomableImage
                key={selectedMemory.id}
                memory={selectedMemory}
                onSwipe={moveMemory}
              />
            )}

            <button
              className="memory-arrow previous"
              onClick={() => moveMemory(-1)}
              disabled={selectedIndex <= 0 || busy}
              aria-label="Previous memory"
            >
              ‹
            </button>

            <button
              className="memory-arrow next"
              onClick={() => moveMemory(1)}
              disabled={
                selectedIndex >=
                  filteredMemories.length - 1 ||
                busy
              }
              aria-label="Next memory"
            >
              ›
            </button>

          </div>

          {/* MEMORY CAPTION */}

          <div className="memory-viewer-caption">

            <p>
              {selectedMemory.caption ||
                "A little moment in time"}
            </p>

            <span>
              {selectedIndex + 1} /{" "}
              {filteredMemories.length}
            </span>

            {selectedMemory.type !== "video" && (
              <small className="memory-gesture-hint">
                SWIPE · PINCH · DOUBLE TAP
              </small>
            )}

          </div>

          {/* HORIZONTAL FILMSTRIP */}

          <div
            className="memory-filmstrip"
            ref={filmstripRef}
          >
            {filteredMemories.map((memory) => (
              <button
                key={memory.id}
                disabled={busy}
                className={`memory-filmstrip-item ${
                  memory.id === selectedId
                    ? "active"
                    : ""
                }`}
                onClick={() => {
                  setError("");
                  setSelectedId(memory.id);
                }}
                aria-label="View memory"
              >
                <MemoryThumbnail memory={memory} />
              </button>
            ))}
          </div>

          {/* VIEWER ACTIONS */}

          <div className="memory-viewer-actions">

            {/* NEW EDIT BUTTON */}

            {selectedMemory.type !== "video" &&
              selectedMemory.image && (
                <button
                  className="memory-edit-button"
                  disabled={busy}
                  onClick={() =>
                    editMemory(selectedMemory)
                  }
                >
                  <span>✎</span>
                  EDIT
                </button>
              )}

            {/* SHARE */}

            <button
              disabled={busy}
              onClick={() =>
                shareMemories([selectedMemory])
              }
            >
              <span>↗</span>
              SHARE
            </button>

            {/* FAVORITE */}

            <button
              disabled={busy}
              onClick={() =>
                toggleFavorite(selectedMemory)
              }
            >
              <span>
                {selectedMemory.favorite
                  ? "♥"
                  : "♡"}
              </span>

              FAVORITE
            </button>

            {/* SAVE */}

            <button
              disabled={busy}
              onClick={() =>
                downloadMemory(selectedMemory)
              }
            >
              <span>↓</span>
              SAVE
            </button>

            {/* DELETE */}

            <button
              className="memory-delete-button"
              disabled={busy}
              onClick={() =>
                removeMemory(selectedMemory)
              }
            >
              <span>×</span>
              DELETE
            </button>

          </div>

          {error && (
            <p className="memories-error" role="alert">
              {error}
            </p>
          )}

        </div>
      )}

      {/* TEMPORARY NOTIFICATION */}

      {notice && (
        <div
          className="memory-toast"
          role="status"
        >
          {notice}
        </div>
      )}

    </div>
  );
}

export default CameraRoll;