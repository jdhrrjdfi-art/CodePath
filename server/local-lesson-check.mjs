// Node entry points opt into this narrowly scoped checker; the Worker does not.
export async function loadLocalPythonCheck() {
  const { pythonLessonCheck } = await import('./python-lesson-check.mjs');
  return pythonLessonCheck();
}
