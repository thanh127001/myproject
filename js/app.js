(() => {
      'use strict';

      const app = document.getElementById('qrGeneratorApp');
      if (!app || typeof QRCode === 'undefined') {
        const message = document.getElementById('errorMessage');
        if (message) { message.textContent = 'The QR code library could not be loaded. Check your internet connection and reload the page.'; message.hidden = false; }
        return;
      }

      const $ = (id) => app.querySelector('#' + id);
      const state = { type: 'url', content: '', generated: false, logoDataUrl: '', logoImage: null };
      const canvas = $('qrCanvas');
      const buttons = {
        png: $('downloadPngButton'), svg: $('downloadSvgButton'),
        copy: $('copyImageButton'), print: $('printButton'), content: $('copyContentButton')
      };

      function value(id) { return $(id).value.trim(); }
      function setError(message) {
        const el = $('errorMessage');
        el.textContent = message || '';
        el.hidden = !message;
      }
      function setStatus(text, success) {
        const badge = $('statusBadge');
        badge.textContent = text;
        badge.className = success
          ? 'badge text-bg-success-subtle border border-success-subtle text-success-emphasis'
          : 'badge text-bg-secondary-subtle border';
      }
      function setActionsEnabled(enabled) {
        Object.values(buttons).forEach((button) => { button.disabled = !enabled; });
      }
      function escapeWifi(text) {
        return text.replace(/\\/g, '\\\\').replace(/([;,:"])/g, '\\$1');
      }
      function buildContent() {
        switch (state.type) {
          case 'url': {
            const url = value('urlInput');
            if (!url) throw new Error('Please enter a website address.');
            try { new URL(url); } catch (_) { throw new Error('Please enter a valid URL, including https:// or http://.'); }
            return url;
          }
          case 'text': {
            const text = $('textInput').value.trim();
            if (!text) throw new Error('Please enter some text.');
            return text;
          }
          case 'wifi': {
            const ssid = $('wifiName').value;
            const security = $('wifiSecurity').value;
            const password = $('wifiPassword').value;
            if (!ssid.trim()) throw new Error('Please enter the Wi-Fi network name.');
            if (security !== 'nopass' && !password) throw new Error('Please enter the Wi-Fi password.');
            return 'WIFI:T:' + security + ';S:' + escapeWifi(ssid) + ';P:' + escapeWifi(password) + ';H:' + ($('wifiHidden').checked ? 'true' : 'false') + ';;';
          }
          default: throw new Error('Unsupported content type.');
        }
      }

      function drawLogoOnCanvas() {
        if (!state.logoImage) return;
        const size = canvas.width;
        const logoSize = size * Number($('qrLogoSize').value) / 100;
        const padding = logoSize * 0.18;
        const boxSize = logoSize + padding * 2;
        const x = (size - boxSize) / 2;
        const y = (size - boxSize) / 2;
        const ctx = canvas.getContext('2d');
        const radius = boxSize * 0.16;
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + boxSize, y, x + boxSize, y + boxSize, radius);
        ctx.arcTo(x + boxSize, y + boxSize, x, y + boxSize, radius);
        ctx.arcTo(x, y + boxSize, x, y, radius);
        ctx.arcTo(x, y, x + boxSize, y, radius);
        ctx.closePath();
        ctx.fill();
        const scale = Math.min(logoSize / state.logoImage.naturalWidth, logoSize / state.logoImage.naturalHeight);
        const width = state.logoImage.naturalWidth * scale;
        const height = state.logoImage.naturalHeight * scale;
        ctx.drawImage(state.logoImage, (size - width) / 2, (size - height) / 2, width, height);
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
      async function generate() {
        setError('');
        try {
          const content = buildContent();
          const size = Number($('qrSize').value);
          const margin = Number($('qrMargin').value);
          if (state.logoImage) $('qrLevel').value = 'H';
          const correctionLevel = $('qrLevel').value;
          await QRCode.toCanvas(canvas, content, {
            width: size, margin: margin,
            errorCorrectionLevel: correctionLevel,
            color: { dark: $('qrForeground').value, light: $('qrBackground').value }
          });
          drawLogoOnCanvas();
          state.content = content;
          state.generated = true;
          canvas.hidden = false;
          $('emptyPreview').hidden = true;
          $('contentPreview').textContent = content;
          setActionsEnabled(true);
          setStatus('Generated', true);
        } catch (error) {
          state.generated = false;
          setActionsEnabled(false);
          setStatus('Needs attention', false);
          setError(error.message || 'Unable to generate the QR code. Please check your input.');
        }
      }

      function setType(type) {
        state.type = type;
        app.querySelectorAll('[data-type]').forEach((button) => {
          const active = button.dataset.type === type;
          button.classList.toggle('active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        app.querySelectorAll('[data-form]').forEach((form) => { form.hidden = form.dataset.form !== type; });
        setError('');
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
        canvas.toBlob((blob) => { if (blob) download(blob, 'qr-code.png'); }, 'image/png');
      }
      async function downloadSvg() {
        try {
          let svg = await QRCode.toString(state.content, {
            type: 'svg', width: Number($('qrSize').value), margin: Number($('qrMargin').value),
            errorCorrectionLevel: state.logoImage ? 'H' : $('qrLevel').value,
            color: { dark: $('qrForeground').value, light: $('qrBackground').value }
          });
          if (state.logoDataUrl) {
            const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
            const root = doc.documentElement;
            const vb = (root.getAttribute('viewBox') || '0 0 100 100').split(/[ ,]+/).map(Number);
            const logoSize = Math.min(vb[2], vb[3]) * Number($('qrLogoSize').value) / 100;
            const pad = logoSize * 0.18;
            const box = logoSize + pad * 2;
            const x = vb[0] + (vb[2] - box) / 2;
            const y = vb[1] + (vb[3] - box) / 2;
            const ns = 'http://www.w3.org/2000/svg';
            const back = doc.createElementNS(ns, 'rect');
            back.setAttribute('x', x); back.setAttribute('y', y);
            back.setAttribute('width', box); back.setAttribute('height', box);
            back.setAttribute('rx', box * 0.16); back.setAttribute('fill', '#ffffff');
            const logo = doc.createElementNS(ns, 'image');
            logo.setAttribute('href', state.logoDataUrl);
            logo.setAttribute('x', vb[0] + (vb[2] - logoSize) / 2);
            logo.setAttribute('y', vb[1] + (vb[3] - logoSize) / 2);
            logo.setAttribute('width', logoSize); logo.setAttribute('height', logoSize);
            logo.setAttribute('preserveAspectRatio', 'xMidYMid meet');
            root.appendChild(back); root.appendChild(logo);
            svg = new XMLSerializer().serializeToString(root);
          }
          download(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'qr-code.svg');
        } catch (error) { setError('Could not create SVG: ' + error.message); }
      }
      async function copyImage() {
        try {
          if (!navigator.clipboard || !window.ClipboardItem) throw new Error('Image clipboard is not supported by this browser. Use Download PNG instead.');
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          setStatus('Image copied', true);
        } catch (error) { setError(error.message || 'Could not copy the image.'); }
      }
      async function copyContent() {
        try {
          await navigator.clipboard.writeText(state.content);
          setStatus('Content copied', true);
        } catch (_) { setError('Could not copy content. Clipboard access may require HTTPS or localhost.'); }
      }
      function printCode() {
        const dataUrl = canvas.toDataURL('image/png');
        const printWindow = window.open('', '_blank');
        if (!printWindow) { setError('Your browser blocked the print window. Allow pop-ups and try again.'); return; }
        printWindow.document.write('<!doctype html><html><head><title>Print QR code</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:30px}img{max-width:90vw;max-height:80vh}h2{font-size:18px}</style></head><body><h2>QR Studio</h2><img src="' + dataUrl + '" alt="QR code"><script>window.onload=function(){window.print();};<\/script></body></html>');
        printWindow.document.close();
      }
      function reset() {
        app.querySelectorAll('input').forEach((input) => {
          if (input.type === 'checkbox') input.checked = false;
          else if (input.type === 'color') input.value = input.id === 'qrForeground' ? '#171923' : '#ffffff';
          else input.value = '';
        });
        $('urlInput').value = 'https://example.com';
        $('qrSize').value = '384'; $('qrMargin').value = '2'; $('qrLevel').value = 'M';
        $('wifiSecurity').value = 'WPA';
        $('qrLogoInput').value = ''; $('qrLogoSize').value = '20';
        state.logoDataUrl = ''; state.logoImage = null;
        $('qrLogoPreview').removeAttribute('src'); $('qrLogoPreviewRow').hidden = true;
        setType('url');
        state.content = ''; state.generated = false;
        canvas.hidden = true; $('emptyPreview').hidden = false;
        $('contentPreview').textContent = 'No content generated yet.';
        setActionsEnabled(false); setStatus('Ready', false); setError('');
      }

      $('typeSelector').addEventListener('click', (event) => {
        const button = event.target.closest('[data-type]');
        if (button) setType(button.dataset.type);
      });
      $('generateButton').addEventListener('click', generate);
      $('resetButton').addEventListener('click', reset);
      $('clearButton').addEventListener('click', () => {
        const active = app.querySelector('[data-form="' + state.type + '"]');
        if (active) active.querySelectorAll('input:not([type=color]):not([type=checkbox]), textarea').forEach((field) => { field.value = ''; });
        if (state.type === 'url') $('urlInput').value = '';
        setError(''); setStatus('Content cleared', false);
      });
      ['qrSize', 'qrMargin', 'qrForeground', 'qrBackground', 'qrLevel'].forEach((id) => {
        $(id).addEventListener('change', () => { if (state.generated) generate(); });
      });
      $('qrLogoInput').addEventListener('change', async (event) => {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
          event.target.value = ''; setError('Please choose a PNG, JPG or WEBP image.'); return;
        }
        if (file.size > 2 * 1024 * 1024) {
          event.target.value = ''; setError('Logo image must be 2 MB or smaller.'); return;
        }
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('Could not read the selected logo.'));
            reader.readAsDataURL(file);
          });
          const image = await loadLogo(dataUrl);
          state.logoDataUrl = dataUrl; state.logoImage = image;
          $('qrLogoPreview').src = dataUrl; $('qrLogoPreviewRow').hidden = false;
          setError('');
          if (state.generated) await generate();
        } catch (error) { setError(error.message); }
      });
      $('removeLogoButton').addEventListener('click', async () => {
        $('qrLogoInput').value = ''; $('qrLogoPreview').removeAttribute('src');
        $('qrLogoPreviewRow').hidden = true; state.logoDataUrl = ''; state.logoImage = null;
        if (state.generated) await generate();
      });
      $('qrLogoSize').addEventListener('change', () => { if (state.generated) generate(); });
      buttons.png.addEventListener('click', downloadPng);
      buttons.svg.addEventListener('click', downloadSvg);
      buttons.copy.addEventListener('click', copyImage);
      buttons.print.addEventListener('click', printCode);
      buttons.content.addEventListener('click', copyContent);

      document.getElementById('year').textContent = new Date().getFullYear();
      setActionsEnabled(false);
    })();
