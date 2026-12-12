(() => {
      'use strict';

      const app = document.getElementById('qrGeneratorApp');
      if (!app || typeof QRCode === 'undefined') {
        const message = document.getElementById('errorMessage');
        if (message) { message.textContent = 'The QR code library could not be loaded. Check your internet connection and reload the page.'; message.hidden = false; }
        return;
      }

      const $ = (id) => app.querySelector('#' + id);
      const state = { type: 'url', content: '', generated: false };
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
          case 'vcard': {
            const first = value('contactFirst'), last = value('contactLast');
            const phone = value('contactPhone'), email = value('contactEmail');
            const org = value('contactOrg'), url = value('contactUrl');
            if (!first && !last && !phone && !email) throw new Error('Enter at least a name, phone number or email address.');
            const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + last + ';' + first + ';;;', 'FN:' + (first + ' ' + last).trim()];
            if (phone) lines.push('TEL;TYPE=CELL:' + phone);
            if (email) lines.push('EMAIL:' + email);
            if (org) lines.push('ORG:' + org);
            if (url) lines.push('URL:' + url);
            lines.push('END:VCARD');
            return lines.join('\n');
          }
          case 'email': {
            const to = value('emailTo'), subject = $('emailSubject').value.trim(), body = $('emailBody').value.trim();
            if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error('Enter a valid recipient email address.');
            return 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
          }
          case 'phone': {
            const phone = value('phoneInput');
            if (!phone) throw new Error('Please enter a phone number.');
            return 'tel:' + phone.replace(/[^\d+*#]/g, '');
          }
          case 'sms': {
            const phone = value('smsPhone'), message = $('smsMessage').value.trim();
            if (!phone) throw new Error('Please enter a phone number.');
            return 'SMSTO:' + phone.replace(/[^\d+]/g, '') + ':' + message;
          }
          default: throw new Error('Unsupported content type.');
        }
      }

      async function generate() {
        setError('');
        try {
          const content = buildContent();
          const size = Number($('qrSize').value);
          const margin = Number($('qrMargin').value);
          await QRCode.toCanvas(canvas, content, {
            width: size, margin: margin,
            errorCorrectionLevel: $('qrLevel').value,
            color: { dark: $('qrForeground').value, light: $('qrBackground').value }
          });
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
          const svg = await QRCode.toString(state.content, {
            type: 'svg', width: Number($('qrSize').value), margin: Number($('qrMargin').value),
            errorCorrectionLevel: $('qrLevel').value,
            color: { dark: $('qrForeground').value, light: $('qrBackground').value }
          });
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
        $('emailSubject').value = ''; $('emailBody').value = ''; $('smsMessage').value = ''; $('textCount').textContent = '0 / 2500';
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
        $('textCount').textContent = $('textInput').value.length + ' / 2500';
        setError(''); setStatus('Content cleared', false);
      });
      $('textInput').addEventListener('input', () => { $('textCount').textContent = $('textInput').value.length + ' / 2500'; });
      ['qrSize', 'qrMargin', 'qrForeground', 'qrBackground', 'qrLevel'].forEach((id) => {
        $(id).addEventListener('change', () => { if (state.generated) generate(); });
      });
      buttons.png.addEventListener('click', downloadPng);
      buttons.svg.addEventListener('click', downloadSvg);
      buttons.copy.addEventListener('click', copyImage);
      buttons.print.addEventListener('click', printCode);
      buttons.content.addEventListener('click', copyContent);

      document.getElementById('year').textContent = new Date().getFullYear();
      setActionsEnabled(false);
    })();
