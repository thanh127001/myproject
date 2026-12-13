(() => {
  'use strict';

  const app = document.getElementById('qrGeneratorApp');
  if (!app || typeof QRCode === 'undefined') return;

  const $ = (id) => app.querySelector('#' + id);
  const state = {
    mode: 'generate',
    type: 'text',
    content: '',
    generated: false,
    logoDataUrl: '',
    logoImage: null,
    generationId: 0
  };
  const PREVIEW_SIZE = 1024;
  let cameraStream = null;
  let cameraFrame = null;
  const canvas = $('qrCanvas');
  const buttons = {
    png: $('downloadPngButton'),
    pdf: $('downloadPdfButton'),
    copy: $('copyImageButton'),
    print: $('printButton'),
    content: $('copyContentButton')
  };
  const contentControls = ['urlInput', 'textInput', 'wifiName', 'wifiPassword', 'wifiSecurity', 'wifiHidden'];
  const optionControls = ['qrSize', 'qrMargin', 'qrForeground', 'qrBackground', 'qrLevel', 'qrLogoInput'];
  const logoSliders = ['qrLogoArea', 'qrLogoImageSize', 'qrLogoRadius'];

  function setStatus(text, success = false) {
    const badge = $('statusBadge');
    badge.hidden = !state.generated;
    badge.textContent = text;
    badge.className = success
      ? 'badge text-bg-success-subtle border border-success-subtle text-success-emphasis'
      : 'badge text-bg-secondary-subtle border';
  }

  function setActionsEnabled(enabled) {
    Object.values(buttons).forEach((button) => { button.disabled = !enabled; });
  }

  function setOptionsEnabled(enabled) {
    optionControls.forEach((id) => { $(id).disabled = !enabled; });
    logoSliders.forEach((id) => { $(id).disabled = !enabled || !state.logoImage; });
    $('removeLogoButton').disabled = !enabled || !state.logoImage;
    $('qrLogoInput').disabled = !enabled;
    $('qrLogoArea').disabled = !enabled || !state.logoImage;
    $('qrLogoImageSize').disabled = !enabled || !state.logoImage;
    $('qrLogoRadius').disabled = !enabled || !state.logoImage;
    $('qrLogoPreviewRow').classList.toggle('opacity-50', !enabled || !state.logoImage);
  }

  function escapeWifi(text) {
    return text.replace(/\\/g, '\\\\').replace(/([;,:"])/g, '\\$1');
  }

  function buildContent() {
    switch (state.type) {
      case 'url': {
        const url = $('urlInput').value.trim();
        if (!url) return null;
        try {
          const parsed = new URL(url);
          if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) return null;
        } catch (_) { return null; }
        return url;
      }
      case 'text': {
        const text = $('textInput').value.trim();
        return text || null;
      }
      case 'wifi': {
        const ssid = $('wifiName').value.trim();
        const security = $('wifiSecurity').value;
        const password = $('wifiPassword').value;
        if (!ssid || (security !== 'nopass' && !password)) return null;
        return 'WIFI:T:' + security + ';S:' + escapeWifi($('wifiName').value) + ';P:' + escapeWifi(password) + ';H:' + ($('wifiHidden').checked ? 'true' : 'false') + ';;';
      }
      default:
        return null;
    }
  }

  function updateLogoSliderLabels() {
    $('qrLogoAreaValue').textContent = $('qrLogoArea').value + '%';
    $('qrLogoImageSizeValue').textContent = $('qrLogoImageSize').value + '%';
    $('qrLogoRadiusValue').textContent = $('qrLogoRadius').value + '%';
  }

  function resetLogoSettings() {
    $('qrLogoArea').value = '20';
    $('qrLogoImageSize').value = '100';
    $('qrLogoRadius').value = '18';
    updateLogoSliderLabels();
  }

  function getLogoSettings() {
    return {
      area: Number($('qrLogoArea').value) / 100,
      imageScale: Number($('qrLogoImageSize').value) / 100,
      radius: Number($('qrLogoRadius').value) / 100
    };
  }

  function drawLogoOnCanvas() {
    if (!state.logoImage) return;
    const size = canvas.width;
    const settings = getLogoSettings();
    const area = size * settings.area;
    const x = (size - area) / 2;
    const y = (size - area) / 2;
    const radius = area * settings.radius;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, y, area, area, radius);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x, y, area, area, radius);
    ctx.clip();
    const imageWidth = area * settings.imageScale;
    const imageHeight = imageWidth * state.logoImage.naturalHeight / state.logoImage.naturalWidth;
    ctx.drawImage(state.logoImage, (size - imageWidth) / 2, (size - imageHeight) / 2, imageWidth, imageHeight);
    ctx.restore();
  }

  function loadLogo(dataUrl) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('The selected logo image could not be loaded.'));
      image.src = dataUrl;
    });
  }

  function clearGeneratedPreview() {
    state.generated = false;
    state.content = '';
    canvas.hidden = true;
    $('emptyPreview').hidden = false;
    $('contentPreview').textContent = 'No content generated yet.';
    setActionsEnabled(false);
    setStatus('Ready');
  }

  async function generateIfReady() {
    const content = buildContent();
    const generationId = ++state.generationId;

    if (!content) {
      clearGeneratedPreview();
      setOptionsEnabled(false);
      return;
    }

    setOptionsEnabled(true);
    try {
      const margin = Number($('qrMargin').value);
      const correctionLevel = state.logoImage ? 'H' : $('qrLevel').value;

      await QRCode.toCanvas(canvas, content, {
        width: PREVIEW_SIZE,
        margin,
        errorCorrectionLevel: correctionLevel,
        color: { dark: $('qrForeground').value, light: $('qrBackground').value }
      });

      if (generationId !== state.generationId) return;
      drawLogoOnCanvas();
      state.content = content;
      state.generated = true;
      canvas.hidden = false;
      $('emptyPreview').hidden = true;
      $('contentPreview').textContent = content;
      setActionsEnabled(true);
      setStatus('Generated', true);
    } catch (_) {
      if (generationId !== state.generationId) return;
      // Ignore transient generation errors and wait for the next input or option change.
      clearGeneratedPreview();
      setOptionsEnabled(true);
    }
  }

  function stopCamera() {
    if (cameraFrame !== null) cancelAnimationFrame(cameraFrame);
    cameraFrame = null;
    if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
    $('scanVideo').srcObject = null;
    $('cameraContainer').hidden = true;
    $('stopCameraButton').hidden = true;
    $('startCameraButton').disabled = false;
    if (!$('scanImagePreview').getAttribute('src')) $('scanImagePlaceholder').classList.remove('d-none');
  }

  function resetGenerateMode() {
    stopCamera();
    $('urlInput').value = 'https://example.com';
    $('textInput').value = '';
    $('wifiName').value = '';
    $('wifiPassword').value = '';
    $('wifiSecurity').value = 'WPA';
    $('wifiHidden').checked = false;
    $('textCount').textContent = '0 / 2500';
    $('qrSize').value = '512';
    $('qrMargin').value = '2';
    $('qrForeground').value = '#171923';
    $('qrBackground').value = '#ffffff';
    $('qrLevel').value = 'M';
    $('qrLogoInput').value = '';
    state.logoDataUrl = '';
    state.logoImage = null;
    resetLogoSettings();
    $('qrLogoPreview').removeAttribute('src');
    $('qrLogoPreview').classList.add('d-none');
    $('qrLogoPreviewPlaceholder').classList.remove('d-none');
    $('qrLogoPreviewRow').classList.add('d-none');
    setType('text');
    setOptionsEnabled(true);
    generateIfReady();
  }

  function setScanImageStatus(message, type = 'normal') {
    setScanResultStatus(message, type);
  }

  function setScanResultStatus(message, type = 'normal') {
    const status = $('scanResultStatus');
    status.className = 'small mt-3' + (type === 'danger' ? ' text-danger' : type === 'success' ? ' text-success' : ' text-secondary');
    status.textContent = message;
  }

  function resetScanMode() {
    stopCamera();
    $('scanImageInput').value = '';
    $('scanImagePreview').removeAttribute('src');
    $('scanImagePreview').hidden = true;
    $('scanImagePlaceholder').classList.remove('d-none');
    $('scanResult').value = '';
    $('scanResult').value = '';
    setScanResultStatus('');
    $('openScanLinkButton').hidden = true;
    $('clearScanQrButton').disabled = true;
    $('copyScanResultButton').disabled = true;
    setScanImageStatus('Choose a scanning method to get started.');
  }

  function setMode(mode) {
    if (!['generate', 'scan'].includes(mode)) return;
    try { sessionStorage.setItem('selectedFunction', mode); } catch (_) {}
    if (mode === state.mode) return;
    state.generationId++;
    if (state.mode === 'generate') clearGeneratedPreview();
    stopCamera();
    state.mode = mode;
    app.querySelectorAll('[data-mode]').forEach(button => {
      const active = button.dataset.mode === mode;
      button.classList.toggle('btn-primary', active);
      button.classList.toggle('btn-outline-primary', !active);
      button.setAttribute('aria-pressed', String(active));
    });
    $('generatePanel').hidden = mode !== 'generate';
    $('scanPanel').hidden = mode !== 'scan';
    $('generatePreviewSection').hidden = mode !== 'generate';
    if (mode === 'generate') resetGenerateMode();
    else {
      clearGeneratedPreview();
      setOptionsEnabled(false);
      resetScanMode();
    }
  }

  function clearScanQr() {
    stopCamera();
    $('scanImageInput').value = '';
    $('scanImagePreview').removeAttribute('src');
    $('scanImagePreview').hidden = true;
    $('scanImagePlaceholder').classList.remove('d-none');
    $('scanResult').value = '';
    $('scanResult').value = '';
    setScanResultStatus('');
    $('openScanLinkButton').hidden = true;
    $('clearScanQrButton').disabled = true;
    setScanImageStatus('QR image cleared. Choose a scanning method to get started.');
  }

  function showScanResult(value) {
    if (!value) return;
    stopCamera();
    $('scanImagePlaceholder').classList.add('d-none');
    $('scanResult').value = value;
    $('clearScanQrButton').disabled = false;
    $('copyScanResultButton').disabled = false;
    setScanResultStatus('QR code detected successfully.', 'success');
    const link = $('openScanLinkButton');
    try {
      const parsed = new URL(value);
      if (['http:', 'https:'].includes(parsed.protocol)) {
        link.href = parsed.href;
        link.hidden = false;
      } else link.hidden = true;
    } catch (_) { link.hidden = true; }
  }

  function scanImage(image) {
    if (typeof jsQR !== 'function') {
      setScanImageStatus('QR scanning library could not be loaded. Refresh the page and try again.', 'danger');
      return;
    }
    const scanCanvas = document.createElement('canvas');
    scanCanvas.width = image.naturalWidth || image.videoWidth || image.width;
    scanCanvas.height = image.naturalHeight || image.videoHeight || image.height;
    if (!scanCanvas.width || !scanCanvas.height) {
      setScanImageStatus('The selected image is invalid or could not be read.', 'danger');
      return;
    }

    const context = scanCanvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, scanCanvas.width, scanCanvas.height);
    const frame = context.getImageData(0, 0, scanCanvas.width, scanCanvas.height);
    const result = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'attemptBoth' });

    if (!result) {
      stopCamera();
      $('scanImageInput').value = '';
      $('scanImagePreview').removeAttribute('src');
      $('scanImagePreview').hidden = true;
      $('scanImagePlaceholder').classList.remove('d-none');
      $('scanResult').value = '';
      $('scanResult').value = '';
      $('openScanLinkButton').hidden = true;
      $('clearScanQrButton').disabled = true;
      setScanResultStatus('');
      setScanImageStatus('Invalid QR image', 'danger');
      return;
    }

    stopCamera();
    $('scanImagePreview').src = scanCanvas.toDataURL('image/png');
    $('scanImagePreview').hidden = false;
    $('scanImagePlaceholder').classList.add('d-none');
    showScanResult(result.data);
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setScanImageStatus('Camera access requires HTTPS or localhost. You can choose an image instead.', 'danger');
      return;
    }
    if (typeof jsQR !== 'function') {
      setScanImageStatus('QR scanning library could not be loaded. Refresh the page and try again.', 'danger');
      return;
    }
    stopCamera();
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
      const video = $('scanVideo');
      video.srcObject = cameraStream;
      $('cameraContainer').hidden = false;
      $('stopCameraButton').hidden = false;
      $('scanImagePreview').hidden = true;
      $('scanImagePlaceholder').classList.add('d-none');
      $('startCameraButton').disabled = true;
      setScanImageStatus('Point your camera at a QR code.');
      await video.play();
      const scanFrame = () => {
        if (!cameraStream || state.mode !== 'scan') return;
        if (video.readyState >= 2 && video.videoWidth) {
          const c = document.createElement('canvas');
          c.width = video.videoWidth; c.height = video.videoHeight;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(video, 0, 0, c.width, c.height);
          const pixels = ctx.getImageData(0, 0, c.width, c.height);
          const result = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' });
          if (result) {
            const snapshot = document.createElement('canvas');
            snapshot.width = video.videoWidth;
            snapshot.height = video.videoHeight;
            snapshot.getContext('2d').drawImage(video, 0, 0, snapshot.width, snapshot.height);
            $('scanImagePreview').src = snapshot.toDataURL('image/png');
            $('scanImagePreview').hidden = false;
            showScanResult(result.data);
            return;
          }
        }
        cameraFrame = requestAnimationFrame(scanFrame);
      };
      cameraFrame = requestAnimationFrame(scanFrame);
    } catch (error) {
      stopCamera();
      setScanImageStatus(error && error.name === 'NotAllowedError'
        ? 'Camera permission denied. Allow camera access or choose an image.'
        : 'Could not start the camera. Check camera availability or choose an image.', 'danger');
    }
  }

  async function pasteScanImage() {
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) {
        setScanImageStatus('Use Ctrl + V to paste an image copied to the clipboard.');
        return;
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find(value => value.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        const image = new Image();
        image.onload = () => { scanImage(image); URL.revokeObjectURL(image.src); };
        image.onerror = () => { setScanImageStatus('Could not read clipboard image.', 'danger'); };
        image.src = URL.createObjectURL(blob);
        return;
      }
      setScanImageStatus('No image found in clipboard.', 'danger');
    } catch (_) {
      setScanImageStatus('Clipboard access was blocked. Use Ctrl + V to paste an image.', 'danger');
    }
  }

  function setType(type) {
    state.type = type;
    app.querySelectorAll('[data-type]').forEach((button) => {
      const active = button.dataset.type === type;
      button.classList.toggle('btn-primary', active);
      button.classList.toggle('btn-outline-primary', !active);
      button.setAttribute('aria-pressed', String(active));
    });
    app.querySelectorAll('[data-form]').forEach((form) => {
      form.hidden = form.dataset.form !== type;
    });
    generateIfReady();
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function downloadPng() {
    if (!state.generated) return;
    const size = Number($('qrSize').value);
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = size;
    exportCanvas.height = size;
    exportCanvas.getContext('2d').drawImage(canvas, 0, 0, size, size);
    exportCanvas.toBlob((blob) => { if (blob) download(blob, 'qr-code.png'); }, 'image/png');
  }

  function downloadPdf() {
    if (!state.generated || !window.jspdf || !window.jspdf.jsPDF) return;
    try {
      const size = Number($('qrSize').value);
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'pt',
        format: [size, size],
        compress: true
      });
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, size, size);
      pdf.save('qr-code.pdf');
    } catch (_) {
      // Ignore export errors without interrupting editing.
    }
  }

  async function copyImage() {
    if (!state.generated) return;
    try {
      if (!navigator.clipboard || !window.ClipboardItem) return;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    } catch (_) {}
  }

  async function copyContent() {
    if (!state.generated) return;
    try { await navigator.clipboard.writeText(state.content); } catch (_) {}
  }

  function printCode() {
    if (!state.generated) return;
    const dataUrl = canvas.toDataURL('image/png');
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write('<!doctype html><html><head><title>Print QR code</title></head><body><h2>QR Studio</h2><img src="' + dataUrl + '" alt="QR code"><script>window.onload=function(){window.print();};<\\/script></body></html>');
    printWindow.document.close();
  }

  function clearContent() {
    // Preserve the selected content type, but clear all content fields.
    $('urlInput').value = '';
    $('textInput').value = '';
    $('wifiName').value = '';
    $('wifiPassword').value = '';
    $('wifiSecurity').value = 'WPA';
    $('wifiHidden').checked = false;
    $('textCount').textContent = '0 / 2500';

    // Restore all QR options to their defaults.
    $('qrSize').value = '512';
    $('qrMargin').value = '2';
    $('qrForeground').value = '#171923';
    $('qrBackground').value = '#ffffff';
    $('qrLevel').value = 'M';
    $('qrLogoInput').value = '';
    state.logoDataUrl = '';
    state.logoImage = null;
    resetLogoSettings();
    $('qrLogoPreview').removeAttribute('src');
    $('qrLogoPreview').classList.add('d-none');
    $('qrLogoPreviewPlaceholder').classList.remove('d-none');
    $('qrLogoPreviewRow').classList.add('d-none');

    state.generationId++;
    clearGeneratedPreview();
    setOptionsEnabled(false);
  }

  $('modeSelector').addEventListener('click', event => {
    const button = event.target.closest('[data-mode]');
    if (button) setMode(button.dataset.mode);
  });
  $('clearScanQrButton').addEventListener('click', clearScanQr);
  $('startCameraButton').addEventListener('click', startCamera);
  $('stopCameraButton').addEventListener('click', stopCamera);
  $('chooseScanImageButton').addEventListener('click', () => $('scanImageInput').click());
  $('scanImageInput').addEventListener('change', event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const image = new Image();
    image.onload = () => { scanImage(image); URL.revokeObjectURL(image.src); };
    image.onerror = () => { setScanImageStatus('Could not load selected image.', 'danger'); };
    image.src = URL.createObjectURL(file);
  });
  $('pasteScanImageButton').addEventListener('click', pasteScanImage);
  $('copyScanResultButton').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('scanResult').value);
      setScanResultStatus('Scanned content copied.', 'success');
    } catch (_) { setScanResultStatus('Could not copy scanned content.', 'danger'); }
  });
  app.addEventListener('paste', event => {
    if (state.mode !== 'scan') return;
    const items = Array.from((event.clipboardData && event.clipboardData.items) || []);
    const item = items.find(value => value.type.startsWith('image/'));
    if (!item) return;
    event.preventDefault();
    const file = item.getAsFile();
    if (!file) return;
    const image = new Image();
    image.onload = () => { scanImage(image); URL.revokeObjectURL(image.src); };
    image.onerror = () => { setScanImageStatus('Could not read pasted image.', 'danger'); };
    image.src = URL.createObjectURL(file);
  });

  $('typeSelector').addEventListener('click', (event) => {
    const button = event.target.closest('[data-type]');
    if (button) setType(button.dataset.type);
  });

  contentControls.forEach((id) => {
    $(id).addEventListener('input', () => {
      if (id === 'textInput') $('textCount').textContent = $('textInput').value.length + ' / 2500';
      generateIfReady();
    });
    $(id).addEventListener('change', generateIfReady);
  });

  optionControls.filter((id) => !['qrLogoInput', 'qrSize'].includes(id)).forEach((id) => {
    $(id).addEventListener('input', generateIfReady);
    $(id).addEventListener('change', generateIfReady);
  });

  $('qrLogoInput').addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      event.target.value = '';
      return;
    }
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read selected image.'));
        reader.readAsDataURL(file);
      });
      const image = await loadLogo(dataUrl);
      if (!buildContent()) return;
      state.logoDataUrl = dataUrl;
      state.logoImage = image;
      resetLogoSettings();
      $('qrLogoPreview').src = dataUrl;
      $('qrLogoPreview').classList.remove('d-none');
      $('qrLogoPreviewPlaceholder').classList.add('d-none');
      $('qrLogoPreviewRow').classList.remove('d-none');
      setOptionsEnabled(true);
      await generateIfReady();
    } catch (_) {
      event.target.value = '';
      state.logoDataUrl = '';
      state.logoImage = null;
      setOptionsEnabled(Boolean(buildContent()));
    }
  });

  $('removeLogoButton').addEventListener('click', () => {
    $('qrLogoInput').value = '';
    $('qrLogoPreview').removeAttribute('src');
    $('qrLogoPreview').classList.add('d-none');
    $('qrLogoPreviewPlaceholder').classList.remove('d-none');
    $('qrLogoPreviewRow').classList.add('d-none');
    state.logoDataUrl = '';
    state.logoImage = null;
    resetLogoSettings();
    setOptionsEnabled(Boolean(buildContent()));
    generateIfReady();
  });

  logoSliders.forEach((id) => {
    $(id).addEventListener('input', () => {
      updateLogoSliderLabels();
      generateIfReady();
    });
  });

  $('clearButton').addEventListener('click', clearContent);
  buttons.png.addEventListener('click', downloadPng);
  buttons.pdf.addEventListener('click', downloadPdf);
  buttons.copy.addEventListener('click', copyImage);
  buttons.print.addEventListener('click', printCode);
  buttons.content.addEventListener('click', copyContent);

  // Restore the selected function for this tab; all function options start at their defaults.
  const yearElement = document.getElementById('year');
  if (yearElement) yearElement.textContent = new Date().getFullYear();
  setOptionsEnabled(false);
  setActionsEnabled(false);

  let initialMode = 'generate';
  try {
    const savedMode = sessionStorage.getItem('selectedFunction');
    if (['generate', 'scan'].includes(savedMode)) initialMode = savedMode;
  } catch (_) {}
  if (initialMode !== 'generate') setMode(initialMode);
  else generateIfReady();
})();
