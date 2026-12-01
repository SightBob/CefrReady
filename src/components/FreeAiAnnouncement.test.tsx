// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ประกาศแจก AI Tutor ฟรี — ขึ้นทุกครั้งที่เข้าหน้าแรก/หน้า /tests
 * จนกว่าผู้ใช้จะติ๊ก "ไม่ต้องแสดงอีก" แล้วปิด (ปุ่ม X/พื้นหลัง/Esc ไม่จำสถานะ)
 */
const pathname = vi.hoisted(() => ({ current: '/' }));
vi.mock('next/navigation', () => ({
  usePathname: () => pathname.current,
}));

import FreeAiAnnouncement from './FreeAiAnnouncement';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'cefr-ready:announcement:free-ai:v3';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  window.localStorage.clear();
  pathname.current = '/';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mount = async () => {
  await act(async () => {
    root.render(<FreeAiAnnouncement />);
  });
};

/** unmount + mount ใหม่ = จำลองการกลับเข้าหน้าอีกครั้ง */
const remount = async () => {
  await act(async () => root.unmount());
  root = createRoot(container);
  await mount();
};

const dialog = () => container.querySelector('[role="dialog"]');
const buttonByText = (text: string) =>
  [...container.querySelectorAll('button')].find((button) => button.textContent?.includes(text));
const closeButton = () => container.querySelector<HTMLButtonElement>('button[aria-label="ปิดประกาศ"]');
const checkbox = () => container.querySelector<HTMLInputElement>('input[type="checkbox"]');

describe('FreeAiAnnouncement', () => {
  it('แสดงบนหน้าแรกและหน้า /tests', async () => {
    await mount();
    expect(dialog()).toBeTruthy();
    expect(container.textContent).toContain('แจก AI Tutor ใช้ฟรี');
    expect(container.textContent).toContain('Facebook');
    const cta = container.querySelector<HTMLAnchorElement>('a[href*="facebook.com"]');
    expect(cta?.href).toContain('facebook.com/profile.php?id=61590152890102');

    pathname.current = '/tests';
    await remount();
    expect(dialog()).toBeTruthy();
  });

  it('ไม่แสดงในหน้าทำข้อสอบและหน้าอื่น', async () => {
    for (const path of ['/tests/focus-form/1', '/progress', '/packages']) {
      pathname.current = path;
      await remount();
      expect(dialog()).toBeNull();
    }
  });

  it('ปิดด้วย X โดยไม่ติ๊ก → กลับมาแสดงอีกครั้ง', async () => {
    await mount();
    await act(async () => closeButton()!.click());

    expect(dialog()).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();

    await remount();
    expect(dialog()).toBeTruthy();
  });

  it('ติ๊ก "ไม่ต้องแสดงอีก" แล้วปิด → ไม่แสดงอีก', async () => {
    await mount();
    await act(async () => checkbox()!.click());
    await act(async () => buttonByText('เข้าใจแล้ว')!.click());

    expect(dialog()).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('dismissed');

    await remount();
    expect(dialog()).toBeNull();
  });

  it('Esc ปิดได้โดยไม่จำสถานะ', async () => {
    await mount();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(dialog()).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();

    await remount();
    expect(dialog()).toBeTruthy();
  });
});
