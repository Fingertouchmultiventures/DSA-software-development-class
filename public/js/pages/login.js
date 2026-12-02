import { clearSession, signIn, signUp } from '../session.js';
import { el, renderAlert } from '../ui.js';

const form = document.querySelector('#account-form');
const status = document.querySelector('#status-area');
const button = document.querySelector('#submit-account');
const toggle = document.querySelector('#toggle-mode');
const roleField = document.querySelector('#role-field');
let creating = false;

toggle.addEventListener('click', () => {
  creating = !creating;
  button.textContent = creating ? 'Create account' : 'Log in';
  toggle.textContent = creating ? 'Back to log in' : 'Create account';
  roleField.classList.toggle('hidden', !creating);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  button.disabled = true;
  renderAlert(status, 'info', creating ? 'Creating account…' : 'Logging in…');
  try {
    const data = Object.fromEntries(new FormData(form));
    const user = creating ? await signUp(data) : await signIn(data);
    renderAlert(status, 'success', `Signed in as ${user.email} (${user.role}).`);
    if (user.role === 'staff') {
      status.firstElementChild.appendChild(el('p', {}, `Share staff account ID ${user.id} with the event organizer to be assigned.`));
      status.firstElementChild.appendChild(el('a', { href: '/checkin.html' }, 'Open staff check-in'));
      return;
    }
    window.location.assign(user.role === 'organizer' ? '/organizer.html' : '/tickets.html');
  } catch (error) {
    renderAlert(status, 'error', error.message || 'Account request failed.');
  } finally {
    button.disabled = false;
  }
});

document.querySelector('.actions').appendChild(el('button', {
  type: 'button',
  className: 'secondary',
  onClick: () => { clearSession(); renderAlert(status, 'info', 'Signed out.'); },
}, 'Sign out'));
