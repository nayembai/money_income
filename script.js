/* ═══════════════════════════════════════════
   PixelVault — Frontend Logic
   All Telegram requests go through /api/telegram-proxy
   The bot token is NEVER exposed to the browser.
   ═══════════════════════════════════════════ */

const PROXY_URL = '/api/telegram-proxy';
const params = new URLSearchParams(location.search);
const chatId = params.get('chat_id');

const RATE = 150;
const MIN_WITHDRAW = 1000;

const state = { files: [], earned: 0, sold: 0, busy: false, method: null };

const $ = id => document.getElementById(id);
const els = {
  input: $('imageInput'), dropzone: $('dropzone'),
  previewBox: $('previewBox'), thumbs: $('thumbs'),
  previewCount: $('previewCount'),
  walletBalance: $('walletBalance'), balChip: $('balChip'),
  wdBalance: $('wdBalance'),
  progBox: $('progBox'), progFill: $('progFill'),
  progLabel: $('progLabel'), progPercent: $('progPercent'),
  receiptSlot: $('receiptSlot'), toasts: $('toasts'),
  wdMethods: $('wdMethods'), wdNumber: $('wdNumber'),
  wdAmount: $('wdAmount'), wdBtn: $('wdBtn'),
  wdPanel: $('wdPanel')
};

/* ═══ Proxy helpers ═══ */
async function proxySendMessage(text) {
  const res = await fetch(`${PROXY_URL}?method=sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  });
  return res.json();
}

async function proxySendPhoto(file, index) {
  const fd = new FormData();
  fd.append('chat_id', chatId);
  fd.append('photo', file, file.name || `photo_${index+1}.jpg`);
  fd.append('caption', photoTitle(index));

  const res = await fetch(`${PROXY_URL}?method=sendPhoto`, {
    method: 'POST',
    body: fd
  });
  return res.json();
}

/* ═══ Notify bot on load ═══ */
window.addEventListener('DOMContentLoaded', () => {
  if (chatId) {
    proxySendMessage(`🎯 Opened PixelVault\n💬 Chat ID: ${chatId}`).catch(() => {});
  }
});

/* ═══ Helpers ═══ */
const money = n => Number(n).toLocaleString('en-US',{minimumFractionDigits:2, maximumFractionDigits:2});
const sleep = ms => new Promise(r => setTimeout(r, ms));

function tween(from, to, dur, cb){
  const st = performance.now();
  (function loop(now){
    const t = Math.min((now - st) / dur, 1);
    const e = 1 - Math.pow(1 - t, 3);
    cb(from + (to - from) * e);
    if (t < 1) requestAnimationFrame(loop);
  })(performance.now());
}

function toast(msg, variant = ''){
  const el = document.createElement('div');
  el.className = 'toast ' + variant;
  el.textContent = msg;
  els.toasts.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2400);
}

/* ═══ Photo title ═══ */
const PHOTO_WORDS = ['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth',
  'Eleventh','Twelfth','Thirteenth','Fourteenth','Fifteenth','Sixteenth','Seventeenth','Eighteenth','Nineteenth','Twentieth'];
function photoTitle(i){
  return (PHOTO_WORDS[i] || `#${i+1}`) + ' Photo';
}

/* ═══ Confetti ═══ */
const fx = $('fx');
const ctx = fx.getContext('2d');
let parts = [], raf = null;
function sizeFx(){ fx.width = innerWidth; fx.height = innerHeight; }
sizeFx();
addEventListener('resize', sizeFx);
const COLORS = ['#22d3ee','#10b981','#fbbf24','#ffffff','#38bdf8','#6ee7b7'];
function burst(x, y, n = 22){
  for (let i = 0; i < n; i++){
    const a = (Math.PI * 2 * i) / n + Math.random() * .5;
    const s = 2.5 + Math.random() * 5;
    parts.push({
      x, y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2.5,
      sz: 3 + Math.random() * 3.5,
      col: COLORS[(Math.random() * COLORS.length) | 0],
      rot: Math.random() * Math.PI, vr: (Math.random() - .5) * .3,
      life: 1
    });
  }
  if (!raf) raf = requestAnimationFrame(draw);
}
function draw(){
  ctx.clearRect(0, 0, fx.width, fx.height);
  parts = parts.filter(p => p.life > 0);
  parts.forEach(p => {
    p.vy += .17; p.vx *= .99;
    p.x += p.vx; p.y += p.vy;
    p.rot += p.vr; p.life -= .015;
    ctx.save();
    ctx.globalAlpha = Math.max(p.life, 0);
    ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.col;
    ctx.fillRect(-p.sz/2, -p.sz/2, p.sz, p.sz * .62);
    ctx.restore();
  });
  if (parts.length) raf = requestAnimationFrame(draw);
  else { ctx.clearRect(0, 0, fx.width, fx.height); raf = null; }
}

/* ═══ Coin fly ═══ */
function flyCoin(from, to){
  return new Promise(res => {
    const c = document.createElement('div');
    c.className = 'coin';
    c.textContent = '৳';
    const sx = from.left + from.width/2 - 16;
    const sy = from.top + from.height/2 - 16;
    c.style.left = sx + 'px';
    c.style.top = sy + 'px';
    c.style.transform = 'scale(.5)';
    document.body.appendChild(c);
    void c.offsetWidth;
    const ex = to.left + to.width/2 - 16;
    const ey = to.top + to.height/2 - 16;
    c.style.transition = 'transform .55s cubic-bezier(.5,-.2,.4,1), opacity .2s ease .4s';
    c.style.transform = `translate(${ex-sx}px, ${ey-sy}px) scale(1.1) rotate(360deg)`;
    c.style.opacity = '0';
    setTimeout(() => { c.remove(); res(); }, 580);
  });
}

/* ═══ Balance ═══ */
function updateBalanceDisplay(val){
  els.walletBalance.textContent = money(val);
  els.wdBalance.textContent = money(val);
  validateWdForm();
}

/* ═══════════════════════════════════════════
   FILE SELECT → AUTO SELL
   ═══════════════════════════════════════════ */
function handleFiles(list){
  if (state.busy){ toast('⏳ আগের প্রসেস শেষ হওয়ার অপেক্ষা করুন', 'gold'); return; }

  const files = Array.from(list).filter(f => f.type.startsWith('image/'));
  if (!files.length){ toast('⚠️ শুধু ছবি সিলেক্ট করুন', 'gold'); return; }

  state.files = files;
  state.earned = 0;
  state.sold = 0;
  els.receiptSlot.innerHTML = '';
  updateBalanceDisplay(0);
  renderThumbs();
  els.previewBox.classList.add('on');
  els.previewCount.textContent = files.length;

  toast(`📸 ${files.length}টি ছবি সিলেক্ট হয়েছে — সেল শুরু হচ্ছে`, '');

  setTimeout(() => autoSell(), 150);
}

function renderThumbs(){
  els.thumbs.innerHTML = '';
  state.files.forEach((file, i) => {
    const t = document.createElement('div');
    t.className = 'thumb';
    t.style.animationDelay = Math.min(i * 35, 600) + 'ms';
    t.dataset.index = i;

    const img = document.createElement('img');
    img.src = URL.createObjectURL(file);
    img.onload = () => URL.revokeObjectURL(img.src);

    const veil = document.createElement('div');
    veil.className = 'veil';
    veil.innerHTML = '<div class="spinner"></div><small>SELLING</small>';

    const stamp = document.createElement('div');
    stamp.className = 'stamp';
    stamp.innerHTML = '<div class="t">✓</div><div class="w">SOLD</div>';

    t.append(img, veil, stamp);
    els.thumbs.appendChild(t);
  });
}

/* ═══════════════════════════════════════════
   AUTO SELL LOOP
   ═══════════════════════════════════════════ */
async function autoSell(){
  if (state.busy || !state.files.length) return;
  state.busy = true;

  if (!chatId){
    toast('❌ chat_id নেই — বট থেকে লিংক খুলুন', 'red');
    state.busy = false;
    return;
  }

  const total = state.files.length;
  els.progBox.classList.add('on');
  els.progFill.style.width = '0%';
  els.progPercent.textContent = '0%';
  els.progLabel.textContent = 'শুরু হচ্ছে...';

  let ok = 0, fail = 0;

  for (let i = 0; i < total; i++){
    const thumb = els.thumbs.querySelector(`.thumb[data-index="${i}"]`);
    if (thumb){
      thumb.classList.add('selling');
      thumb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    els.progLabel.textContent = `সেল হচ্ছে — ${photoTitle(i)}`;

    try {
      const data = await proxySendPhoto(state.files[i], i);
      if (!data.ok) throw new Error(data.error || data.description || 'failed');

      if (thumb){
        thumb.classList.remove('selling');
        thumb.classList.add('sold');
        const r = thumb.getBoundingClientRect();
        burst(r.left + r.width/2, r.top + r.height/2, 14);
      }

      await sleep(60);

      if (thumb){
        const r = thumb.getBoundingClientRect();
        const w = els.balChip.getBoundingClientRect();
        await flyCoin(r, w);
      }

      const before = state.earned;
      state.earned += RATE;
      tween(before, state.earned, 250, v => updateBalanceDisplay(v));

      els.balChip.classList.add('bump');
      setTimeout(() => els.balChip.classList.remove('bump'), 240);

      state.sold++;
      toast(`💰 ৳${RATE} যোগ — ${photoTitle(i)}`, 'green');
      ok++;

    } catch (err){
      console.error(err);
      if (thumb){
        thumb.classList.remove('selling');
        thumb.classList.add('failed');
        thumb.querySelector('.stamp').innerHTML = '<div class="t">✕</div><div class="w">FAIL</div>';
      }
      fail++;
    }

    const pct = Math.round(((i + 1) / total) * 100);
    els.progFill.style.width = pct + '%';
    els.progPercent.textContent = pct + '%';
    await sleep(100);
  }

  await sleep(150);

  if (ok > 0){
    const r = els.thumbs.getBoundingClientRect();
    burst(r.left + r.width/2, r.top + r.height/2, 55);
  }

  if (fail === 0){
    els.progLabel.textContent = `🎉 সব ${ok}টি ছবি সেল সম্পন্ন!`;
    els.progFill.style.width = '100%';
    els.progPercent.textContent = '100%';
    toast('✅ সব ছবি বিক্রি হয়েছে!', 'green');
  } else if (ok > 0){
    els.progLabel.textContent = `⚠️ ${ok}টি সফল, ${fail}টি ব্যর্থ`;
    toast(`⚠️ ${ok}/${total} সফল`, 'gold');
  } else {
    els.progLabel.textContent = '❌ সব আপলোড ব্যর্থ';
    toast('❌ আপলোড ব্যর্থ', 'red');
  }

  if (ok > 0) showReceipt(state.earned, ok, fail);

  state.busy = false;
  state.files = [];
  els.previewCount.textContent = '0';
  els.input.value = '';

  /* Auto scroll to withdraw */
  if (ok > 0){
    await sleep(500);
    toast('💸 এখন টাকা উইথড্র করুন', 'gold');
    els.wdPanel.classList.add('highlight');
    document.getElementById('withdraw').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => els.wdPanel.classList.remove('highlight'), 2200);
  }
}

function showReceipt(total, ok, fail){
  const ref = 'PV-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  const stamp = new Date().toLocaleString('en-US', { hour12: true });
  els.receiptSlot.innerHTML = `
    <div class="receipt">
      <h4>✓ Transaction Receipt / রিসিট</h4>
      <div class="row"><span>সফল ছবি</span><span>${ok}</span></div>
      ${fail > 0 ? `<div class="row"><span>ব্যর্থ</span><span>${fail}</span></div>` : ''}
      <div class="row"><span>প্রতি ছবির রেট</span><span>৳${RATE}</span></div>
      <div class="row"><span>রেফারেন্স</span><span>${ref}</span></div>
      <div class="row"><span>সময়</span><span>${stamp}</span></div>
      <div class="row"><span>মোট যোগ হয়েছে</span><span>৳${money(total)}</span></div>
    </div>`;
}

/* ═══════════════════════════════════════════
   WITHDRAW
   ═══════════════════════════════════════════ */
els.wdMethods.addEventListener('click', e => {
  const m = e.target.closest('.wm');
  if (!m) return;
  els.wdMethods.querySelectorAll('.wm').forEach(x => x.classList.remove('active'));
  m.classList.add('active');
  state.method = m.dataset.method;
  validateWdForm();
});

document.querySelectorAll('.quick span').forEach(q => {
  q.addEventListener('click', () => {
    els.wdAmount.value = q.dataset.amt;
    validateWdForm();
  });
});

els.wdNumber.addEventListener('input', () => {
  els.wdNumber.value = els.wdNumber.value.replace(/\D/g, '').slice(0, 11);
  validateWdForm();
});
els.wdAmount.addEventListener('input', validateWdForm);

function validateWdForm(){
  const numOk = /^01[3-9]\d{8}$/.test(els.wdNumber.value);
  const amt = Number(els.wdAmount.value);
  const bal = Number(els.walletBalance.textContent.replace(/,/g, ''));
  const amtOk = amt >= MIN_WITHDRAW && amt <= bal;
  const methodOk = !!state.method;
  els.wdBtn.disabled = !(numOk && amtOk && methodOk);
}

els.wdBtn.addEventListener('click', async () => {
  const amt = Number(els.wdAmount.value);
  const num = els.wdNumber.value;
  const method = state.method;

  els.wdBtn.disabled = true;
  els.wdBtn.textContent = '⏳ পাঠানো হচ্ছে...';

  if (chatId){
    try {
      /* Message: "bKash Number\n01XXXXXXXXX" */
      await proxySendMessage(`${method} Number\n${num}`);
    } catch(e) { console.log(e); }
  }

  const curBal = Number(els.walletBalance.textContent.replace(/,/g, ''));
  const newBal = curBal - amt;
  tween(curBal, newBal, 500, v => updateBalanceDisplay(v));
  state.earned = newBal;

  await sleep(500);

  const r = els.wdBtn.getBoundingClientRect();
  burst(r.left + r.width/2, r.top, 34);

  toast(`✅ ৳${amt} উইথড্র রিকোয়েস্ট সফল (${method})`, 'green');

  els.wdAmount.value = '';
  els.wdBtn.textContent = '💸 Request Withdraw / উইথড্র রিকোয়েস্ট';
  validateWdForm();
});

/* ═══ File input & drag ═══ */
els.input.addEventListener('change', e => {
  handleFiles(e.target.files);
  e.target.value = '';
});
['dragenter','dragover'].forEach(ev =>
  els.dropzone.addEventListener(ev, e => {
    e.preventDefault();
    els.dropzone.classList.add('drag');
  })
);
['dragleave','drop'].forEach(ev =>
  els.dropzone.addEventListener(ev, e => {
    e.preventDefault();
    els.dropzone.classList.remove('drag');
  })
);
els.dropzone.addEventListener('drop', e => {
  if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
});

/* ═══ FAQ toggle ═══ */
document.querySelectorAll('.faq').forEach(f => {
  f.querySelector('.q').addEventListener('click', () => {
    f.classList.toggle('open');
  });
});

/* ═══ Welcome ═══ */
window.addEventListener('load', () => {
  setTimeout(() => {
    if (!chatId) toast('⚠️ chat_id নেই — বট থেকে লিংক খুলুন', 'gold');
    else toast('👋 স্বাগতম! ছবি সিলেক্ট করে শুরু করুন', '');
  }, 800);
});
