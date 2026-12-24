// The event form and the home screen open short; the older checks work on the full ones.
export const openAll = () => {
  document.querySelector('[data-more][aria-expanded="false"]')?.click();
  document.querySelector('[data-end-other]')?.click();
  const h = document.querySelector('[data-home-more]'); if (h?.textContent.includes('כל המסך')) h.click();
};
