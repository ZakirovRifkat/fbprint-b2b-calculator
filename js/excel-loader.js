// ExcelJS загружается по первому запросу Excel и затем используется повторно.
let pending;

export function loadExcelJs() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  pending ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      pending = null;
      script.remove();
      reject(new Error('Не удалось подготовить файл Excel: нет связи с сервером'));
    };
    script.src =
      document.querySelector('meta[name="fbprint-excel-src"]')?.content ||
      'assets/vendor/exceljs.min.js';
    script.onload = () => {
      if (window.ExcelJS) resolve(window.ExcelJS);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return pending;
}
