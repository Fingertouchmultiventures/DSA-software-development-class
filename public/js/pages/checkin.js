import { checkInTicket } from '../api.js';
import { renderAlert } from '../ui.js';

const form = document.querySelector('#checkin-form');
const status = document.querySelector('#status-area');
const button = document.querySelector('#checkin-button');
const scanButton = document.querySelector('#start-scan');
const video = document.querySelector('#scanner');
let stream;
let scanFrame;

scanButton.addEventListener('click', async () => {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
    renderAlert(status, 'error', 'This browser does not support camera QR scanning. Paste the ticket token instead.');
    return;
  }
  try {
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream;
    video.classList.remove('hidden');
    await video.play();
    const scan = async () => {
      if (!stream?.active) return;
      const results = await detector.detect(video);
      if (results.length) {
        form.elements.ticketToken.value = results[0].rawValue;
        renderAlert(status, 'success', 'Ticket QR captured. Submit to check in.');
        stopCamera();
        return;
      }
      scanFrame = requestAnimationFrame(scan);
    };
    scan();
  } catch (error) {
    renderAlert(status, 'error', error.message || 'Could not start camera scanner.');
    stopCamera();
  }
});

function stopCamera() {
  if (scanFrame) cancelAnimationFrame(scanFrame);
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = undefined;
  video.srcObject = null;
  video.classList.add('hidden');
}

window.addEventListener('pagehide', stopCamera);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  button.disabled = true;
  renderAlert(status, 'info', 'Checking ticket…');
  try {
    const result = await checkInTicket(Object.fromEntries(new FormData(form)));
    renderAlert(status, 'success', `Admitted ticket ${result.reference}.`);
    form.elements.ticketToken.value = '';
  } catch (error) {
    renderAlert(status, 'error', error.message || 'Ticket check-in failed.');
  } finally {
    button.disabled = false;
  }
});
