import { generateTypesetImages, preloadHandwritingFonts } from './typesetter.js';
import {
  hasNativeAlbum,
  saveImageToAlbum,
  openPhotoSettings,
  triggerHaptic,
  showToast,
  readClipboardText
} from './native.js';

// 应用启动时立即在后台预加载与解码手写字体
preloadHandwritingFonts();

// 状态管理
let pastedImageSrc = null;
let imageWidth = 250;
let nonlinearVal = 60; // 0 ~ 100 非线性度百分比
let currentGeneratedImages = [];

// DOM 元素引用
const aiInput = document.getElementById('ai-input');
const imageUpload = document.getElementById('image-upload');
const uploadBtn = document.getElementById('upload-btn');
const previewImgContainer = document.getElementById('preview-img-container');
const imgScale = document.getElementById('img-scale');
const imgScaleVal = document.getElementById('img-scale-val');
const nonlinearSlider = document.getElementById('nonlinear-slider');
const nonlinearValText = document.getElementById('nonlinear-val-text');
const nonlinearTierBadge = document.getElementById('nonlinear-tier-badge');
const presetBtns = document.querySelectorAll('.preset-btn');
const writingOptions = document.querySelectorAll('input[name="writing"]');
const savedWriting = localStorage.getItem('physics_page_writing');
for (const option of writingOptions) {
  if (option.value === savedWriting) option.checked = true;
  option.addEventListener('change', () => {
    localStorage.setItem('physics_page_writing', option.value);
    triggerHaptic('light');
  });
}
const btnInsertBackslash = document.getElementById('btn-insert-backslash');
const btnPasteText = document.getElementById('btn-paste-text');
const btnClearAll = document.getElementById('btn-clear-all');
const genBtn = document.getElementById('gen-btn');
const outputContainer = document.getElementById('output-container');
const saveButton = document.getElementById('save-all');
const saveLabel = document.getElementById('save-label');
const saveFeedback = document.getElementById('save-feedback');
const saveMessage = document.getElementById('save-message');
const photoSettings = document.getElementById('photo-settings');
let savedPages = 0;
let saving = false;
const emptyState = document.getElementById('empty-state');
const outputCountBadge = document.getElementById('output-count-badge');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxClose = document.getElementById('lightbox-close');

// ==========================================================================
// 1. 非线性等级描述与 UI 更新
// ==========================================================================
function getNonlinearTierDesc(val) {
  if (val === 0) return '规整端楷';
  if (val <= 35) return '秀雅微澜';
  if (val <= 70) return '自然生动';
  if (val < 100) return '笔势纵逸';
  return '极大非线性扭曲';
}

function updateNonlinearUI(val) {
  nonlinearVal = Math.max(0, Math.min(100, parseInt(val, 10) || 0));
  if (nonlinearSlider) nonlinearSlider.value = nonlinearVal;
  if (nonlinearValText) nonlinearValText.innerText = `${nonlinearVal}%`;
  if (nonlinearTierBadge) nonlinearTierBadge.innerText = getNonlinearTierDesc(nonlinearVal);

  presetBtns.forEach(btn => {
    const btnVal = parseInt(btn.getAttribute('data-val'), 10);
    btn.classList.toggle('active', btnVal === nonlinearVal);
  });
}

// ==========================================================================
// 2. 草稿持久化与初始化
// ==========================================================================
function loadDraft() {
  const savedText = localStorage.getItem('physics_draft_text');
  const savedScale = localStorage.getItem('physics_draft_scale');
  const savedNonlinear = localStorage.getItem('physics_draft_nonlinear');
  if (savedText && !aiInput.value) {
    aiInput.value = savedText;
  }
  if (savedScale) {
    imageWidth = parseInt(savedScale, 10);
    imgScale.value = imageWidth;
    imgScaleVal.innerText = `${imageWidth} px`;
  }
  if (savedNonlinear !== null) {
    updateNonlinearUI(parseInt(savedNonlinear, 10));
  } else {
    updateNonlinearUI(65);
  }
}

function saveDraft() {
  localStorage.setItem('physics_draft_text', aiInput.value);
  localStorage.setItem('physics_draft_scale', imageWidth.toString());
  localStorage.setItem('physics_draft_nonlinear', nonlinearVal.toString());
}

// ==========================================================================
// 2. 双反斜杠 \\ 插入与文本编辑操作 (直接插入两个真实反斜杠 \\)
// ==========================================================================
function insertDoubleBackslash() {
  const start = aiInput.selectionStart;
  const end = aiInput.selectionEnd;
  const val = aiInput.value;
  const insertion = '\\\\'; // 两个真实反斜杠字符

  aiInput.value = val.substring(0, start) + insertion + val.substring(end);
  aiInput.selectionStart = aiInput.selectionEnd = start + insertion.length;
  aiInput.focus();

  triggerHaptic('light');
  saveDraft();
}

btnInsertBackslash.addEventListener('click', insertDoubleBackslash);

aiInput.addEventListener('input', saveDraft);

btnPasteText.addEventListener('click', async () => {
  triggerHaptic('light');
  const text = await readClipboardText();
  if (text) {
    const start = aiInput.selectionStart;
    const end = aiInput.selectionEnd;
    const val = aiInput.value;
    aiInput.value = val.substring(0, start) + text + val.substring(end);
    aiInput.selectionStart = aiInput.selectionEnd = start + text.length;
    aiInput.focus();
    saveDraft();
    showToast('已从剪贴板粘贴文本');
  } else {
    showToast('未能获取剪贴板内容，请手动长按粘贴');
  }
});

btnClearAll.addEventListener('click', () => {
  triggerHaptic('warning');
  aiInput.value = '';
  pastedImageSrc = null;
  previewImgContainer.innerHTML = '📷 点击上传配图 / 剪贴板粘贴 (可选)';
  outputContainer.innerHTML = '';
  outputContainer.appendChild(emptyState);
  emptyState.style.display = 'flex';
  outputCountBadge.innerText = '[ 待生成 ]';
  currentGeneratedImages = [];
  resetSaveState();
  saveDraft();
  showToast('已清空所有内容');
});

// ==========================================================================
// 3. 配图上传与剪贴板图片处理
// ==========================================================================
uploadBtn.addEventListener('click', () => {
  imageUpload.click();
});

imageUpload.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      pastedImageSrc = event.target.result;
      updateImagePreview();
      triggerHaptic('light');
    };
    reader.readAsDataURL(file);
  }
});

window.addEventListener('paste', (e) => {
  const items = (e.clipboardData || e.originalEvent.clipboardData)?.items;
  if (!items) return;
  for (let item of items) {
    if (item.type.indexOf('image/') === 0) {
      const blob = item.getAsFile();
      const reader = new FileReader();
      reader.onload = (event) => {
        pastedImageSrc = event.target.result;
        updateImagePreview();
        triggerHaptic('medium');
        showToast('已加载剪贴板配图');
      };
      reader.readAsDataURL(blob);
      break;
    }
  }
});

function updateImagePreview() {
  if (pastedImageSrc) {
    previewImgContainer.innerHTML = `
      <div class="preview-chip">
        <img src="${pastedImageSrc}">
        <span>配图已载入</span>
        <button type="button" class="remove-img-btn" id="remove-img-btn">移除</button>
      </div>
    `;
    document.getElementById('remove-img-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      pastedImageSrc = null;
      previewImgContainer.innerHTML = '📷 点击上传配图 / 剪贴板粘贴 (可选)';
      imageUpload.value = '';
      triggerHaptic('light');
    });
  } else {
    previewImgContainer.innerHTML = '📷 点击上传配图 / 剪贴板粘贴 (可选)';
  }
}

imgScale.addEventListener('input', (e) => {
  imageWidth = parseInt(e.target.value, 10);
  imgScaleVal.innerText = `${imageWidth} px`;
  saveDraft();
});

// 非线性滑块与预设按钮交互
if (nonlinearSlider) {
  nonlinearSlider.addEventListener('input', (e) => {
    updateNonlinearUI(e.target.value);
    saveDraft();
  });
  nonlinearSlider.addEventListener('change', () => {
    triggerHaptic('light');
  });
}

presetBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    triggerHaptic('light');
    const val = parseInt(btn.getAttribute('data-val'), 10);
    updateNonlinearUI(val);
    saveDraft();
  });
});

// ==========================================================================
// 4. 一键排版生成
// ==========================================================================
async function handleGenerate() {
  if (saving || genBtn.disabled) return;
  const rawText = aiInput.value.trim();
  if (!rawText && !pastedImageSrc) {
    triggerHaptic('error');
    showToast('请先输入解析文本或上传配图！');
    return;
  }

  triggerHaptic('medium');
  genBtn.disabled = true;
  saveButton.disabled = true;
  btnClearAll.disabled = true;
  genBtn.innerHTML = '<span>⏳ 正在拼命排版中，请稍候...</span>';

  try {
    const captureZone = document.getElementById('capture-zone');

    const images = await generateTypesetImages({
      rawText,
      pastedImageSrc,
      imageWidth,
      nonlinearIntensity: nonlinearVal / 100,
      pageWriting: Number(document.querySelector('input[name="writing"]:checked').value),
      captureZone,
      onProgress: ({ message }) => {
        genBtn.innerHTML = `<span>⏳ ${message}</span>`;
      }
    });

    currentGeneratedImages = images;
    renderOutputCards(images);
    resetSaveState();

    triggerHaptic('success');
    genBtn.innerHTML = '<span>✅ 生成成功！(重新调整可再次点击)</span>';
    genBtn.style.background = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
    showToast(`🎉 排版完成！共生成 ${images.length} 页 A4 高清图`);

    // 移动端自动平滑滚动到结果区域
    if (window.innerWidth < 960) {
      document.querySelector('.output-header').scrollIntoView({ behavior: 'smooth' });
    }
  } catch (e) {
    console.error('Typesetting error:', e);
    triggerHaptic('error');
    alert('⛔ 排版发生错误：\n' + e.message);
    genBtn.innerHTML = '<span>⚡ 一键自动排版并生成图片</span>';
    genBtn.style.background = '';
  } finally {
    genBtn.disabled = false;
    btnClearAll.disabled = false;
    saveButton.disabled = savedPages === currentGeneratedImages.length;
  }
}

genBtn.addEventListener('click', handleGenerate);

// ==========================================================================
// 5. 结果展示与相册保存
// ==========================================================================
function resetSaveState() {
  savedPages = 0;
  saveButton.hidden = !hasNativeAlbum || !currentGeneratedImages.length;
  saveLabel.innerText = '保存全部到相册';
  saveFeedback.hidden = photoSettings.hidden = true;
  saveMessage.innerText = '';
}

// 逐页传递原 JPEG。只有系统确认写入后才移动游标，重试不重复保存已完成的页。
saveButton.addEventListener('click', async () => {
  const images = currentGeneratedImages;
  const total = images.length;
  if (saving || genBtn.disabled || savedPages >= total) return;
  saving = true;
  saveButton.disabled = genBtn.disabled = btnClearAll.disabled = true;
  saveFeedback.hidden = photoSettings.hidden = true;
  triggerHaptic('medium');
  try {
    while (savedPages < total) {
      saveLabel.innerText = '保存中 ' + (savedPages + 1) + ' / ' + total;
      await saveImageToAlbum(images[savedPages]);
      savedPages++;
    }
    saveLabel.innerText = '已保存 ' + total + ' 页';
    triggerHaptic('success');
    showToast('已将全部 ' + total + ' 页保存到相册');
  } catch (error) {
    saveLabel.innerText = savedPages ? '继续保存剩余 ' + (total - savedPages) + ' 页' : '重新保存到相册';
    const prefix = savedPages ? '已保存 ' + savedPages + ' 页。' : '';
    saveMessage.innerText = prefix + '第 ' + (savedPages + 1) + ' 页未保存。' +
      (error?.message || '请重试。');
    photoSettings.hidden = error?.code !== 'PHOTO_DENIED';
    saveFeedback.hidden = false;
    triggerHaptic('error');
  } finally {
    saving = false;
    genBtn.disabled = btnClearAll.disabled = false;
    saveButton.disabled = savedPages === total;
  }
});

photoSettings.addEventListener('click', async () => {
  try {
    await openPhotoSettings();
  } catch {
    showToast('请手动打开设置，在本应用的照片权限中允许添加照片。');
  }
});

function renderOutputCards(images) {
  outputContainer.innerHTML = '';
  emptyState.style.display = 'none';

  outputCountBadge.innerText = `[ 共 ${images.length} 页 ]`;

  images.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = 'output-card';
    card.innerHTML = `
      <div class="output-card-header">
        <span>📄 PAGE ${String(item.pageIndex).padStart(2, '0')} / ${String(images.length).padStart(2, '0')}</span>
        <span>A4 RETINA 2X</span>
      </div>
      <img src="${item.dataUrl}" alt="Page ${item.pageIndex}" data-idx="${idx}">
      <div class="output-card-actions">
        <button type="button" class="card-action-btn btn-view-img" data-idx="${idx}">🔍 点击查看大图</button>
      </div>
    `;

    // 绑定单张大图查看
    card.querySelector('img').addEventListener('click', () => openLightbox(item.dataUrl));
    card.querySelector('.btn-view-img').addEventListener('click', () => openLightbox(item.dataUrl));

    outputContainer.appendChild(card);
  });
}



// 大图灯箱查看
function openLightbox(src) {
  lightboxImg.src = src;
  lightbox.style.display = 'flex';
  triggerHaptic('light');
}

function closeLightbox() {
  lightbox.style.display = 'none';
  lightboxImg.src = '';
}

lightboxClose.addEventListener('click', closeLightbox);
lightbox.addEventListener('click', (e) => {
  if (e.target === lightbox) closeLightbox();
});

// ==========================================================================
// 6. 注册 Service Worker (PWA 离线支持，开发模式下自动注销以防缓存旧版页面)
// ==========================================================================
if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) {
        registration.unregister();
      }
    });
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys.forEach((k) => caches.delete(k));
      });
    }
  } else {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.log('SW registration skipped or failed:', err);
      });
    });
  }
}

// ==========================================================================
// 7. 主题模式切换 (白天模式 / 黑夜模式 / 自动跟随系统)
// ==========================================================================
const themeButtons = document.querySelectorAll('.theme-seg-btn');
const themeMeta = document.querySelector('meta[name="theme-color"]');

function applyTheme(mode) {
  let activeTheme = mode;
  if (mode === 'auto') {
    const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    activeTheme = isDark ? 'dark' : 'light';
  }

  document.documentElement.setAttribute('data-theme', activeTheme);
  document.documentElement.setAttribute('data-theme-mode', mode);

  if (themeMeta) {
    themeMeta.setAttribute('content', activeTheme === 'dark' ? '#07090e' : '#f0fdf4');
  }

  themeButtons.forEach(btn => {
    if (btn.getAttribute('data-theme-val') === mode) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  localStorage.setItem('physics_theme_mode', mode);
}

themeButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.getAttribute('data-theme-val');
    triggerHaptic('light');
    applyTheme(mode);
    const modeNames = { auto: '跟随系统', light: '清爽绿意白天模式', dark: '复古未来黑夜模式' };
    showToast(`已切换至: ${modeNames[mode]}`);
  });
});

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  const savedMode = localStorage.getItem('physics_theme_mode') || 'auto';
  if (savedMode === 'auto') {
    applyTheme('auto');
  }
});

// 初始化加载
const initialThemeMode = localStorage.getItem('physics_theme_mode') || 'auto';
applyTheme(initialThemeMode);
loadDraft();
