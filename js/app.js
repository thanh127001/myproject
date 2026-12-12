(() => {
  'use strict';

  const app = document.getElementById('qrGeneratorApp');
  if (!app || typeof QRCode === 'undefined') return;

  const $ = (id) => app.querySelector('#' + id);
  const state = {
    type: 'url',
    content: '',
    generated: false,
    logoDataUrl: '',
    logoImage: null,
    generationId: 0
  };
  const PREVIEW_SIZE = 1024;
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

  // Initial state: generate a QR code automatically when the content is valid.
  const yearElement = document.getElementById('year');
  if (yearElement) yearElement.textContent = new Date().getFullYear();
  setOptionsEnabled(false);
  setActionsEnabled(false);
  generateIfReady();
})();
