/** Access to the test browser (happy-dom, see scripts/test-setup.ts). Tests only. */
interface HappyDom {
  setURL(url: string): void;
}

export const happyDom = (window as unknown as { happyDOM: HappyDom }).happyDOM;
