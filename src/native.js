import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

const PhotoSaver = registerPlugin('PhotoSaver');

export const isNativePlatform = () => Capacitor.isNativePlatform();

/**
 * 触发触感反馈
 * @param {'light'|'medium'|'heavy'|'success'|'warning'|'error'} type
 */
export async function triggerHaptic(type = 'light') {
  try {
    if (!Capacitor.isPluginAvailable('Haptics')) return;
    if (type === 'light') {
      await Haptics.impact({ style: ImpactStyle.Light });
    } else if (type === 'medium') {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else if (type === 'heavy') {
      await Haptics.impact({ style: ImpactStyle.Heavy });
    } else if (type === 'success') {
      await Haptics.notification({ type: NotificationType.Success });
    } else if (type === 'warning') {
      await Haptics.notification({ type: NotificationType.Warning });
    } else if (type === 'error') {
      await Haptics.notification({ type: NotificationType.Error });
    }
  } catch (e) {
    // 忽略非移动端或不支持触感环境的报错
  }
}

/**
 * 显示提示信息 (HUD Toast)
 * @param {string} text
 */
export function showToast(text) {
  const existing = document.getElementById('web-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'web-toast';
  toast.className = 'cyber-toast';
  toast.innerText = text;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-show');
  }, 10);

  setTimeout(() => {
    toast.classList.remove('toast-show');
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

export const hasNativeAlbum = ['ios', 'android'].includes(Capacitor.getPlatform());

export async function saveImageToAlbum({ dataUrl, pageIndex }) {
  if (!Capacitor.isPluginAvailable('PhotoSaver')) {
    throw new Error('相册组件未加载，请重新打开应用后重试。');
  }
  const result = await PhotoSaver.savePhoto({ data: dataUrl, page: pageIndex });
  if (result?.success !== true) throw new Error(result?.error || '相册未确认写入，请重试。');
}

export async function openPhotoSettings() {
  await PhotoSaver.openSettings();
}

/**
 * 从剪贴板读取文本
 */
export async function readClipboardText() {
  try {
    if (navigator.clipboard && navigator.clipboard.readText) {
      return await navigator.clipboard.readText();
    }
  } catch (e) {
    console.warn('Clipboard read failed:', e);
  }
  return null;
}
