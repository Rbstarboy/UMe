const params = new URLSearchParams(window.location.search);
const isPlus = params.get('plus') === 'true';
const initialMinutes = Number(params.get('minutes')) || 10;

const matchProfiles = [
  { name: 'Aarav', location: 'Pune, India · 2 km away', interest: 'Film nerd · chai enthusiast', topic: 'Music & late-night thoughts', letter: 'A', reply: 'I keep coming back to old Hindi soundtracks. What’s on your repeat list?' },
  { name: 'Mira', location: 'Bengaluru, India · 7 km away', interest: 'Illustrator · weekend explorer', topic: 'Places worth getting lost in', letter: 'M', reply: 'I’m planning a tiny coastal trip soon. What place surprised you the most?' },
  { name: 'Noah', location: 'Singapore · 3,900 km away', interest: 'Home cook · curious human', topic: 'The best comfort food', letter: 'N', reply: 'Mine is definitely noodles at midnight. What food fixes a bad day for you?' },
];

let profileIndex = 0;
let remainingSeconds = isPlus ? null : initialMinutes * 60;
let toastHandle;

const sessionState = document.querySelector('#session-state');
const sessionMode = document.querySelector('#session-mode');
const timer = document.querySelector('#session-timer');
const timerCaption = document.querySelector('#timer-caption');
const remoteName = document.querySelector('#remote-name');
const remoteLocation = document.querySelector('#remote-location');
const remoteInterest = document.querySelector('#remote-interest');
const roomTopic = document.querySelector('#room-topic');
const conversation = document.querySelector('#conversation');
const toast = document.querySelector('#toast');
const toastMessage = document.querySelector('#toast-message');

function showToast(message, duration = 3000) {
  toastMessage.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastHandle);
  toastHandle = setTimeout(() => toast.classList.remove('show'), duration);
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const secs = (seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${secs}`;
}

function setTimer() {
  if (isPlus) {
    timer.textContent = '∞';
    timerCaption.textContent = 'UMe Plus · unlimited chats';
    sessionMode.textContent = 'UMe Plus active';
    return;
  }
  timer.textContent = formatTime(Math.max(remainingSeconds, 0));
  if (remainingSeconds <= 60) timer.style.color = 'var(--coral-soft)';
}

function endSession() {
  sessionState.textContent = 'Session ended';
  document.querySelector('.session-pill').classList.add('session-ended');
  document.querySelectorAll('.room-control, #next-button, #message-input, .message-form button').forEach((control) => { control.disabled = true; });
  timerCaption.textContent = 'Your free time is up';
  showToast('Your free time is up. Watch another ad to chat again.', 5500);
}

function renderProfile(profile) {
  remoteName.textContent = profile.name;
  remoteLocation.textContent = profile.location;
  remoteInterest.textContent = profile.interest;
  roomTopic.textContent = profile.topic;
  const avatar = document.querySelector('.message-avatar');
  if (avatar) avatar.textContent = profile.letter;
}

function addMessage(kind, name, text, letter) {
  const message = document.createElement('div');
  message.className = `${kind}-message`;
  message.innerHTML = `<span class="message-avatar">${letter}</span><div><small>${name}</small><p></p></div>`;
  message.querySelector('p').textContent = text;
  conversation.appendChild(message);
  conversation.scrollTop = conversation.scrollHeight;
}

function nextMatch() {
  profileIndex = (profileIndex + 1) % matchProfiles.length;
  const profile = matchProfiles[profileIndex];
  sessionState.textContent = 'Finding someone…';
  document.querySelector('.connection-chip').innerHTML = '<i></i> Connecting';
  showToast('Looking for a fresh conversation…', 1100);
  setTimeout(() => {
    renderProfile(profile);
    document.querySelector('.connection-chip').innerHTML = '<i></i> Connected';
    sessionState.textContent = 'Session active';
    addMessage('stranger', profile.name, profile.reply, profile.letter);
    showToast(`${profile.name} is here — say hey 👋`);
  }, 750);
}

function toggleRoomControl(button, onLabel, offLabel) {
  const isOff = button.classList.toggle('is-off');
  button.setAttribute('aria-pressed', String(!isOff));
  button.setAttribute('aria-label', isOff ? onLabel : offLabel);
  return isOff;
}

document.querySelector('#next-button').addEventListener('click', nextMatch);
document.querySelector('#end-button').addEventListener('click', () => { window.location.href = './index.html'; });
document.querySelector('#report-button').addEventListener('click', () => showToast('Thanks — this match has been reported.'));

document.querySelector('#mic-toggle').addEventListener('click', (event) => {
  const off = toggleRoomControl(event.currentTarget, 'Turn microphone on', 'Mute microphone');
  showToast(off ? 'Microphone muted.' : 'Microphone is on.');
});
document.querySelector('#camera-toggle').addEventListener('click', (event) => {
  const off = toggleRoomControl(event.currentTarget, 'Turn camera on', 'Turn camera off');
  document.querySelector('#local-camera-label').textContent = off ? 'Camera off' : 'Camera on';
  showToast(off ? 'Camera is off.' : 'Camera is on.');
});
document.querySelector('#speaker-toggle').addEventListener('click', (event) => {
  const off = toggleRoomControl(event.currentTarget, 'Turn speaker on', 'Turn speaker off');
  showToast(off ? 'Speaker muted.' : 'Speaker is on.');
});

document.querySelector('#message-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = document.querySelector('#message-input');
  const message = input.value.trim();
  if (!message) return;
  addMessage('you', 'You', message, 'Y');
  input.value = '';
  setTimeout(() => addMessage('stranger', matchProfiles[profileIndex].name, 'That’s a good one — tell me more.', matchProfiles[profileIndex].letter), 650);
});

document.querySelector('#theme-toggle').addEventListener('click', () => {
  document.documentElement.classList.toggle('light-mode');
  document.querySelector('#theme-toggle').setAttribute('aria-label', document.documentElement.classList.contains('light-mode') ? 'Toggle dark mode' : 'Toggle light mode');
});

if (isPlus) document.querySelector('.session-pill').classList.add('plus-session');
setTimer();
setInterval(() => {
  if (remainingSeconds === null || remainingSeconds <= 0) return;
  remainingSeconds -= 1;
  setTimer();
  if (remainingSeconds === 0) endSession();
}, 1000);
