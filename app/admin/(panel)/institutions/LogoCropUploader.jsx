'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import {
  computeSquareCropSourceRect,
  detectInstitutionLogoFormat,
  INSTITUTION_LOGO_EXT_BY_MIME,
  MAX_INSTITUTION_LOGO_BYTES,
} from '../../../../lib/admin/institution-logo-guards.js';

function getInitials(name) {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

function normalizeDeclaredMime(rawType) {
  const base = String(rawType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  return base;
}

function loadImageDimensions(objectUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        element: img,
      });
    };
    img.onerror = () => {
      reject(new Error('Browser could not decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function buildCroppedFilename(originalName, ext) {
  const raw = String(originalName || 'logo').trim();
  const dotIdx = raw.lastIndexOf('.');
  const stem = dotIdx > 0 ? raw.slice(0, dotIdx) : raw;
  const safeStem = stem.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'logo';
  return `${safeStem}-square.${ext}`;
}

export default function LogoCropUploader({
  currentLogoUrl = null,
  institutionName = 'Institution',
  stagedFile = null,
  removeMarked = false,
  onSelectFile,
  onMarkRemove = null,
  disabled = false,
  idPrefix = 'inst-logo',
}) {
  const fileInputRef = useRef(null);
  const cropImgRef = useRef(null);
  const viewportRef = useRef(null);
  const dragStateRef = useRef(null);

  const [stagedPreviewUrl, setStagedPreviewUrl] = useState(null);
  const [sourceFile, setSourceFile] = useState(null);
  const [sourceMimeType, setSourceMimeType] = useState('');
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState(null);
  const [naturalSize, setNaturalSize] = useState(null); // { width, height }
  const [cropEnabled, setCropEnabled] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offsetXRatio, setOffsetXRatio] = useState(0);
  const [offsetYRatio, setOffsetYRatio] = useState(0);
  const [stagedKind, setStagedKind] = useState('none'); // 'none' | 'original' | 'cropped'
  const [localError, setLocalError] = useState('');
  const [applyingCrop, setApplyingCrop] = useState(false);

  // Clean up object URL for staged preview
  useEffect(() => {
    if (!stagedFile) {
      setStagedPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(stagedFile);
    setStagedPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [stagedFile]);

  // Clean up object URL for source cropper image
  useEffect(() => {
    if (!sourcePreviewUrl) return undefined;
    return () => {
      URL.revokeObjectURL(sourcePreviewUrl);
    };
  }, [sourcePreviewUrl]);

  // Reset internal crop state if parent clears stagedFile externally
  useEffect(() => {
    if (!stagedFile && stagedKind !== 'none') {
      setStagedKind('none');
    }
  }, [stagedFile, stagedKind]);

  function resetFileInput() {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function clearAllSelection() {
    setLocalError('');
    setSourceFile(null);
    setSourceMimeType('');
    setSourcePreviewUrl(null);
    setNaturalSize(null);
    setCropEnabled(false);
    setZoom(1);
    setOffsetXRatio(0);
    setOffsetYRatio(0);
    setStagedKind('none');
    resetFileInput();
    onSelectFile?.(null);
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    setLocalError('');
    if (file.size === 0) {
      onSelectFile?.(null);
      setStagedKind('none');
      setLocalError('Selected file is empty (0 bytes). Choose a valid PNG, JPEG, or WebP image.');
      resetFileInput();
      return;
    }

    const declaredMime = normalizeDeclaredMime(file.type);
    if (declaredMime === 'image/svg+xml') {
      onSelectFile?.(null);
      setStagedKind('none');
      setLocalError('SVG images are not allowed. Only PNG, JPEG, or WebP images are permitted.');
      resetFileInput();
      return;
    }

    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      onSelectFile?.(null);
      setStagedKind('none');
      setLocalError('Unable to read the selected file.');
      resetFileInput();
      return;
    }

    const detected = detectInstitutionLogoFormat(bytes);
    if (!detected.ok) {
      onSelectFile?.(null);
      setStagedKind('none');
      setLocalError(detected.error);
      resetFileInput();
      return;
    }

    if (
      declaredMime &&
      declaredMime !== 'application/octet-stream' &&
      declaredMime !== detected.mimeType
    ) {
      onSelectFile?.(null);
      setStagedKind('none');
      setLocalError(
        `File extension/MIME (${declaredMime}) does not match actual binary format (${detected.mimeType}).`
      );
      resetFileInput();
      return;
    }

    const nextSourceUrl = URL.createObjectURL(file);
    let dims;
    try {
      dims = await loadImageDimensions(nextSourceUrl);
    } catch (err) {
      URL.revokeObjectURL(nextSourceUrl);
      onSelectFile?.(null);
      setStagedKind('none');
      setLocalError(err?.message || 'Unable to decode image.');
      resetFileInput();
      return;
    }

    setSourceFile(file);
    setSourceMimeType(detected.mimeType);
    setSourcePreviewUrl(nextSourceUrl);
    setNaturalSize({ width: dims.width, height: dims.height });
    setZoom(1);
    setOffsetXRatio(0);
    setOffsetYRatio(0);

    if (file.size <= MAX_INSTITUTION_LOGO_BYTES) {
      setStagedKind('original');
      onMarkRemove?.(false);
      onSelectFile?.(file);
    } else {
      setStagedKind('none');
      onSelectFile?.(null);
      setLocalError(
        `File is ${file.size.toLocaleString()} bytes; maximum is 51,200 bytes (50 KiB) without compression. Enable the 1:1 square crop frame to trim a smaller region, or choose a smaller file.`
      );
    }
  }

  function handleToggleCrop(nextEnabled) {
    setLocalError('');
    setCropEnabled(nextEnabled);
    if (!nextEnabled && sourceFile) {
      if (sourceFile.size <= MAX_INSTITUTION_LOGO_BYTES) {
        setStagedKind('original');
        onMarkRemove?.(false);
        onSelectFile?.(sourceFile);
      } else {
        setStagedKind('none');
        onSelectFile?.(null);
        setLocalError(
          `Original file is ${sourceFile.size.toLocaleString()} bytes, exceeding 51,200 bytes (50 KiB). Crop a smaller 1:1 square region or choose a smaller file.`
        );
      }
    }
  }

  async function handleApplyCrop() {
    if (!sourceFile || !naturalSize || !cropImgRef.current) return;
    setLocalError('');
    setApplyingCrop(true);

    try {
      const rect = computeSquareCropSourceRect({
        naturalWidth: naturalSize.width,
        naturalHeight: naturalSize.height,
        zoom,
        offsetXRatio,
        offsetYRatio,
      });

      const canvas = document.createElement('canvas');
      canvas.width = rect.size;
      canvas.height = rect.size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setLocalError('Canvas 2D context is unavailable in this browser.');
        return;
      }

      ctx.drawImage(
        cropImgRef.current,
        rect.sx,
        rect.sy,
        rect.size,
        rect.size,
        0,
        0,
        rect.size,
        rect.size
      );

      const targetMime = sourceMimeType || 'image/png';
      const blob = await new Promise((resolve) => {
        canvas.toBlob(resolve, targetMime, 1.0);
      });

      if (!blob || blob.size === 0) {
        setLocalError('Failed generating cropped square image.');
        return;
      }

      if (blob.size > MAX_INSTITUTION_LOGO_BYTES) {
        setStagedKind('none');
        onSelectFile?.(null);
        setLocalError(
          `Cropped square image is ${blob.size.toLocaleString()} bytes, exceeding the 51,200-byte (50 KiB) limit. Zoom in for a smaller square crop or choose a smaller source file.`
        );
        return;
      }

      const ext = INSTITUTION_LOGO_EXT_BY_MIME[targetMime] || 'png';
      const croppedFile = new File([blob], buildCroppedFilename(sourceFile.name, ext), {
        type: targetMime,
      });

      setStagedKind('cropped');
      onMarkRemove?.(false);
      onSelectFile?.(croppedFile);
    } finally {
      setApplyingCrop(false);
    }
  }

  const cropRect =
    cropEnabled && naturalSize
      ? computeSquareCropSourceRect({
          naturalWidth: naturalSize.width,
          naturalHeight: naturalSize.height,
          zoom,
          offsetXRatio,
          offsetYRatio,
        })
      : null;

  function handlePointerDown(event) {
    if (!cropRect || !naturalSize || !viewportRef.current || disabled) return;
    const maxOffsetX = naturalSize.width - cropRect.size;
    const maxOffsetY = naturalSize.height - cropRect.size;
    if (maxOffsetX <= 0 && maxOffsetY <= 0) return;

    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startOffsetXRatio: offsetXRatio,
      startOffsetYRatio: offsetYRatio,
      viewportPx: viewportRef.current.clientWidth || 220,
      cropSize: cropRect.size,
      maxOffsetX,
      maxOffsetY,
    };
  }

  function handlePointerMove(event) {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const pxToNat = drag.cropSize / Math.max(1, drag.viewportPx);

    if (drag.maxOffsetX > 0) {
      const deltaRatioX = (-dx * pxToNat) / (drag.maxOffsetX / 2);
      setOffsetXRatio(Math.max(-1, Math.min(1, drag.startOffsetXRatio + deltaRatioX)));
    }
    if (drag.maxOffsetY > 0) {
      const deltaRatioY = (-dy * pxToNat) / (drag.maxOffsetY / 2);
      setOffsetYRatio(Math.max(-1, Math.min(1, drag.startOffsetYRatio + deltaRatioY)));
    }
  }

  function handlePointerUp(event) {
    if (dragStateRef.current?.pointerId === event.pointerId) {
      dragStateRef.current = null;
    }
  }

  const activePreviewUrl = stagedPreviewUrl || (!removeMarked ? currentLogoUrl : null);

  return (
    <div className={styles.logoUploaderBox}>
      <div className={styles.logoUploaderTop}>
        <div className={styles.logoPreviewFrame} aria-label="Logo preview">
          {activePreviewUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={activePreviewUrl}
              alt={`${institutionName} logo preview`}
              className={styles.logoPreviewImg}
            />
          ) : (
            <span className={styles.instLogoFallbackLarge}>{getInitials(institutionName)}</span>
          )}
        </div>

        <div className={styles.logoUploaderMeta}>
          <div className={styles.logoUploaderTitleRow}>
            <span className={styles.label}>Institution Logo (PNG, JPEG, WebP · Max 50 KiB)</span>
            <span className={styles.depChip}>No compression</span>
          </div>

          <p className={styles.metaSubtext}>
            {stagedFile ? (
              <>
                Ready: <strong>{stagedFile.name}</strong> ·{' '}
                <strong>{stagedFile.size.toLocaleString()}</strong> / 51,200 bytes{' '}
                {stagedKind === 'cropped'
                  ? '(1:1 square crop, native pixels, uncompressed)'
                  : '(original file untouched)'}
              </>
            ) : removeMarked ? (
              'Current saved logo is marked for removal when saved.'
            ) : currentLogoUrl ? (
              'Current saved logo is active. Upload a replacement image or remove it.'
            ) : (
              'Optional. Upload an image up to 51,200 bytes (50 KiB) with zero compression.'
            )}
          </p>

          <div className={styles.actionRow}>
            <label
              htmlFor={`${idPrefix}-file`}
              className={`${styles.smallBtn} ${disabled ? styles.smallBtnDisabled : ''}`}
            >
              {sourceFile || currentLogoUrl ? 'Choose Image...' : 'Upload Logo...'}
            </label>
            <input
              ref={fileInputRef}
              id={`${idPrefix}-file`}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              disabled={disabled}
              className={styles.srOnlyInput}
            />

            {sourceFile ? (
              <button
                type="button"
                className={`${styles.smallBtn} ${cropEnabled ? styles.smallBtnPrimary : ''}`}
                onClick={() => handleToggleCrop(!cropEnabled)}
                disabled={disabled}
              >
                {cropEnabled ? 'Keep Original File (No Crop)' : 'Square Crop Frame (1:1)'}
              </button>
            ) : null}

            {stagedFile || sourceFile ? (
              <button
                type="button"
                className={styles.smallBtn}
                onClick={clearAllSelection}
                disabled={disabled}
              >
                Clear Selected
              </button>
            ) : null}

            {currentLogoUrl && onMarkRemove ? (
              <button
                type="button"
                className={`${styles.smallBtn} ${
                  removeMarked ? '' : styles.smallBtnDanger
                }`}
                onClick={() => {
                  clearAllSelection();
                  onMarkRemove(!removeMarked);
                }}
                disabled={disabled}
              >
                {removeMarked ? 'Undo Remove' : 'Remove Current Logo'}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {localError ? (
        <div className={styles.alertError} role="alert">
          {localError}
        </div>
      ) : null}

      {cropEnabled && sourcePreviewUrl && naturalSize && cropRect ? (
        <div className={styles.logoCropPanel} aria-label="1:1 square crop frame">
          <div className={styles.logoCropViewportWrap}>
            <div
              ref={viewportRef}
              className={styles.logoCropViewport}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              title="Drag to position inside the 1:1 square frame"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={cropImgRef}
                src={sourcePreviewUrl}
                alt="Source image inside 1:1 square crop frame"
                draggable={false}
                className={styles.logoCropImage}
                style={{
                  width: `${(naturalSize.width / cropRect.size) * 100}%`,
                  height: `${(naturalSize.height / cropRect.size) * 100}%`,
                  left: `${-(cropRect.sx / cropRect.size) * 100}%`,
                  top: `${-(cropRect.sy / cropRect.size) * 100}%`,
                }}
              />
              <div className={styles.logoCropGridOverlay} aria-hidden="true" />
            </div>
            <span className={styles.metaSubtext}>
              Crop output: {cropRect.size} × {cropRect.size} px (1:1 native)
            </span>
          </div>

          <div className={styles.logoCropControls}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor={`${idPrefix}-zoom`}>
                Square Zoom ({zoom.toFixed(2)}x)
              </label>
              <input
                id={`${idPrefix}-zoom`}
                type="range"
                min="1"
                max="4"
                step="0.05"
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                disabled={disabled}
                className={styles.rangeInput}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor={`${idPrefix}-pan-x`}>
                Horizontal Pan
              </label>
              <input
                id={`${idPrefix}-pan-x`}
                type="range"
                min="-1"
                max="1"
                step="0.02"
                value={offsetXRatio}
                onChange={(e) => setOffsetXRatio(Number(e.target.value))}
                disabled={disabled || naturalSize.width <= cropRect.size}
                className={styles.rangeInput}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor={`${idPrefix}-pan-y`}>
                Vertical Pan
              </label>
              <input
                id={`${idPrefix}-pan-y`}
                type="range"
                min="-1"
                max="1"
                step="0.02"
                value={offsetYRatio}
                onChange={(e) => setOffsetYRatio(Number(e.target.value))}
                disabled={disabled || naturalSize.height <= cropRect.size}
                className={styles.rangeInput}
              />
            </div>

            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.smallBtnPrimary}
                onClick={handleApplyCrop}
                disabled={disabled || applyingCrop}
              >
                {applyingCrop ? 'Applying Crop...' : 'Apply 1:1 Crop'}
              </button>
              <button
                type="button"
                className={styles.smallBtn}
                onClick={() => handleToggleCrop(false)}
                disabled={disabled || applyingCrop}
              >
                Skip Crop / Use Original
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
