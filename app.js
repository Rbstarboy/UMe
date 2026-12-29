const adModal = document.querySelector('#ad-modal');
const upgradeModal = document.querySelector('#upgrade-modal');
const toast = document.querySelector('#toast');
const toastMessage = document.querySelector('#toast-message');
const adButton = document.querySelector('#ad-button');
const startButton = document.querySelector('#start-button');
const watchAdConfirm = document.querySelector('#watch-ad-confirm');
const premiumConfirm = document.querySelector('#premium-confirm');
const themeToggle = document.querySelector('#theme-toggle');
const matchStatus = document.querySelector('#match-status');
const skipButton = document.querySelector('#skip-button');
const onlineCount = document.querySelector('#online-count');

let hasTenMinutes = false;
let hasPremium = false;
let activeMatch = false;
let matchSeconds = 0;
let timerHandle;
let toastHandle;

function openModal(modal) {
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  modal.querySelector('.modal-close')?.focus();
}

function closeModal(modal) {
  modal.hidden = true;
  if (!document.querySelector('.modal-backdrop:not([hidden])')) document.body.style.overflow = '';
}

function showToast(message, duration = 3200) {
  toastMessage.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastHandle);
  toastHandle = setTimeout(() => toast.classList.remove('show'), duration);
}

function updateOnlineCount() {
  const base = 18492 + Math.floor(Math.sin(Date.now() / 25000) * 37);
  onlineCount.textContent = base.toLocaleString('en-IN');
}

function startMatch() {
  if (!hasPremium && !hasTenMinutes) {
    openModal(adModal);
    return;
  }
  window.location.href = hasPremium ? './chat.html?plus=true' : './chat.html?minutes=10';
}

function showAdModal() {
  if (hasTenMinutes) {
    showToast('You already have 10 free minutes ready.');
    return;
  }
  openModal(adModal);
}

function playAd() {
  watchAdConfirm.disabled = true;
  watchAdConfirm.innerHTML = '<span>◌</span> Playing sponsor message…';
  document.querySelector('#ad-progress-wrap').hidden = false;
  const bar = document.querySelector('#ad-progress-bar');
  const label = document.querySelector('#ad-progress-label');
  let progress = 0;
  const adInterval = setInterval(() => {
    progress += 20;
    bar.style.width = `${progress}%`;
    label.textContent = progress < 100 ? 'Playing sponsor message…' : 'All done — your time is unlocked.';
    if (progress >= 100) {
      clearInterval(adInterval);
      hasTenMinutes = true;
      watchAdConfirm.disabled = false;
      watchAdConfirm.innerHTML = '<span>✓</span> Start my 10 minutes';
      watchAdConfirm.onclick = () => {
        closeModal(adModal);
        showToast('10 minutes unlocked. Find someone kind.');
        startMatch();
      };
    }
  }, 380);
}

function goPremium() {
  hasPremium = true;
  hasTenMinutes = true;
  closeModal(upgradeModal);
  document.querySelector('#upgrade-button .price-main > small').textContent = 'Active · unlimited chats';
  document.querySelector('#upgrade-button').classList.add('premium-active');
  showToast('UMe Plus is active — no ads, just conversations.');
}

adButton.addEventListener('click', showAdModal);
document.querySelector('#price-ad-button').addEventListener('click', showAdModal);
startButton.addEventListener('click', startMatch);
watchAdConfirm.addEventListener('click', playAd);
document.querySelector('#upgrade-button').addEventListener('click', () => openModal(upgradeModal));
premiumConfirm.addEventListener('click', goPremium);

skipButton.addEventListener('click', () => {
  if (!activeMatch) {
    showToast('Start matching to meet someone new.');
    return;
  }
  matchStatus.textContent = 'Finding someone else…';
  showToast('Looking for a fresh conversation…');
  setTimeout(() => {
    matchStatus.textContent = 'You’re connected';
    showToast('New match found — say hey 👋');
  }, 650);
});

themeToggle.addEventListener('click', () => {
  document.documentElement.classList.toggle('light-mode');
  themeToggle.setAttribute('aria-label', document.documentElement.classList.contains('light-mode') ? 'Toggle dark mode' : 'Toggle light mode');
});

document.querySelectorAll('[data-close-modal]').forEach((button) => {
  button.addEventListener('click', () => closeModal(document.querySelector(`#${button.dataset.closeModal}`)));
});

document.querySelectorAll('.modal-backdrop').forEach((modal) => {
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal(modal);
  });
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') document.querySelectorAll('.modal-backdrop:not([hidden])').forEach(closeModal);
});

document.querySelector('#login-button').addEventListener('click', () => showToast('Log in will be available in the next build.'));
setInterval(updateOnlineCount, 25000);
updateOnlineCount();
