export { uploadAuthorDirectory } from './author-directory-upload.mjs';

/** DOM-only control panel. Confirmed values remain separate from pending edits and live telemetry. */
export function createAuthorPropertiesPanel({ root, i18n = root.ownerDocument.defaultView?.cwbWorkbenchI18n, fetchState, saveState, uploadFile = null, uploadDirectory = null, onBusyChange = () => {}, onError = () => {} }) {
  const doc = root.ownerDocument;
  const { t, paint, unbind } = i18n;
  let selected = null, confirmed = null, epoch = 0, busy = false, refreshRequested = false;
  let importAbort = null, committing = false;
  const setBusy = value => { busy = value; onBusyChange(value); };
  const element = (tag, text) => {
    const node = doc.createElement(tag);
    if (typeof text === 'function' || (typeof text === 'string' && text !== '')) paint(node, 'textContent', text);
    return node;
  };
  const status = element('p'), fields = element('div'), reset = element('button', () => t("authorReset")), refresh = element('button', () => t("authorRefresh"));
  const cancel = element('button', () => t("cancelFolderImport")); cancel.type = 'button'; cancel.className = 'text-button'; cancel.hidden = true;
  cancel.dataset.authorDirectoryCancel = ''; cancel.addEventListener('click', () => { if (!committing) importAbort?.abort(); });
  status.className = 'effect-hint'; status.setAttribute('aria-live', 'polite');
  fields.className = 'author-property-fields'; fields.dataset.authorFields = '';
  reset.type = refresh.type = 'button'; reset.className = refresh.className = 'text-button';
  reset.dataset.authorReset = ''; refresh.dataset.authorRefresh = '';
  root.replaceChildren(element('summary', () => t("authorProperties")), status, fields, reset, refresh, cancel);
  const message = (state) => {
    const live = state?.live;
    if (live?.phase === 'failed') return t("authorLiveFailed");
    if (live?.phase === 'unsupported') return t("authorLiveUnsupported");
    if (live?.phase !== 'ready') return t("authorReadbackPending");
    if (live.method === 'engine-readback' && live.source === 'workbench-preview') {
      return t("authorWorkbenchReadback");
    }
    return live.method === 'engine-readback' ? t("authorSceneReadback") : t("authorCallbackDone");
  };
  const disable = (value) => {
    for (const input of fields.querySelectorAll('input, select, button')) input.disabled = value || input.dataset.fileUnavailable === 'true';
    reset.disabled = value || !confirmed || !Object.keys(confirmed.schema).length;
    refresh.disabled = value;
    cancel.hidden = !importAbort; cancel.disabled = !importAbort || committing;
  };
  const finishBusy = (version) => {
    if (version !== epoch) return;
    setBusy(false); disable(false);
    if (refreshRequested) { refreshRequested = false; void load(); }
  };
  const edit = async (operation, transfer = false) => {
    if (busy || !confirmed || !selected) return { ok: false };
    const identity = selected.id, version = epoch, before = confirmed;
    const controller = transfer ? new AbortController() : null;
    if (controller) { importAbort = controller; committing = false; }
    setBusy(true); disable(true); paint(status, "textContent", () => t("savingAuthor"));
    try {
      const next = await operation(identity, before.revision, controller?.signal, {
        onProgress({ completed, total }) { if (version === epoch && !controller?.signal.aborted) paint(status, "textContent", () => t("folderImportProgress", { completed, total })); },
        onCommit() { if (version === epoch) { committing = true; cancel.disabled = true; paint(status, "textContent", () => t("folderImportCommit")); } },
      });
      if (version === epoch && selected?.id === identity) { confirmed = next; render(); }
      return { ok: true };
    } catch (error) {
      if (version === epoch) {
        confirmed = before; render(); paint(status, "textContent", () => controller?.signal.aborted ? t("folderImportCancelled") : t("authorSaveFailed"));
        if (!controller?.signal.aborted) onError(error);
      }
      return { ok: false };
    } finally {
      if (importAbort === controller) { importAbort = null; committing = false; }
      finishBusy(version);
    }
  };
  const save = (values, defaults = false) => edit((id, revision) => saveState(id, { revision, ...(defaults ? { reset: true } : { values }) }));
  const saveFile = (key, file) => {
    if (!file || !uploadFile) return Promise.resolve({ ok: false });
    const spec = confirmed?.schema[key];
    if (spec?.type !== 'file' || !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > 64 * 1024 ** 2
      || typeof file.name !== 'string' || !spec.extensions.some(ext => file.name.toLowerCase().endsWith(ext))) {
      onError(Error(t("authorChooseFile"))); return Promise.resolve({ ok: false });
    }
    return edit((id, revision) => uploadFile(id, key, file, revision));
  };
  const saveDirectory = (key, selection) => {
    if (busy || !confirmed || !selected || !uploadDirectory || !selection?.length) return Promise.resolve({ ok: false });
    const spec = confirmed.schema[key];
    if (spec?.type !== 'directory' || selection.length > 1024) { onError(Error(t("authorChooseFolder"))); return Promise.resolve({ ok: false }); }
    const files = Array.from(selection).filter(file => typeof file.name === 'string' && spec.extensions.some(ext => file.name.toLowerCase().endsWith(ext)));
    if (!files.length || files.length > 128 || files.some(file => !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > 64 * 1024 ** 2)
      || files.reduce((sum, file) => sum + file.size, 0) > 256 * 1024 ** 2) {
      onError(Error(t("authorFolderLimit"))); return Promise.resolve({ ok: false });
    }
    return edit((id, revision, signal, progress) => uploadDirectory(id, key, files, revision, { signal, ...progress }), true);
  };
  const render = () => {
    fields.replaceChildren();
    if (!confirmed) return;
    paint(status, "textContent", () => message(confirmed) + (confirmed?.discarded ? t("authorSchemaChanged") : ''));
    if (!Object.keys(confirmed.schema).length) { paint(status, "textContent", () => t("authorSchemaEmpty")); disable(busy); return; }
    let index = 0;
    for (const [key, spec] of Object.entries(confirmed.schema)) {
      const row = element('div'), label = element('label', spec.label), readback = element('output');
      row.className = 'author-property-row'; row.dataset.authorProperty = key;
      const value = confirmed.values[key];
      const live = confirmed.live?.values?.[key];
      paint(readback, "textContent", () => confirmed.live?.method === 'engine-readback' && live !== undefined ? t("actualValue", { value: live }) : t("readbackUnavailable"));
      readback.className = 'author-property-readback';
      let input;
      if (spec.type === 'file' || spec.type === 'directory') {
        const directory = spec.type === 'directory';
        const group = element('div'), picker = element('input'), current = element('span'), clear = element('button', () => t("clear"));
        const pickerControl = element('div');
        const pickerLabel = element('b', () => t(directory ? "chooseFolder" : "chooseFile"));
        pickerControl.className = 'localized-file-picker';
        pickerLabel.setAttribute('aria-hidden', 'true');
        pickerControl.append(picker, pickerLabel);
        group.className = 'author-file-controls'; picker.type = 'file'; picker.accept = spec.extensions.join(',');
        if (directory) { picker.multiple = true; picker.webkitdirectory = true; picker.setAttribute('webkitdirectory', ''); }
        picker.id = 'cwb-author-input-' + index++; label.htmlFor = picker.id;
        picker.dataset.fileUnavailable = String(!(directory ? uploadDirectory : uploadFile) || confirmed.fileSelectionAvailable === false);
        picker.setAttribute('aria-label', spec.label);
        paint(current, "textContent", () => value ? (value.startsWith(directory ? 'cwb-author-directories/' : 'cwb-author-files/')
          ? t("selectedManaged", { kind: directory ? t("folder") : t("file") }) + value.slice(-20) : t("authorDefaultFile", { kind: directory ? t("folder") : t("file") }) + value) : t("noAuthorFile", { kind: directory ? t("folder") : t("file") }));
        clear.type = 'button'; clear.className = 'text-button'; clear.dataset.authorFileClear = key;
        picker.addEventListener('change', () => { if (directory) void saveDirectory(key, picker.files); else { const file = picker.files?.[0]; if (file) void saveFile(key, file); } });
        clear.addEventListener('click', () => { void save({ [key]: '' }); });
        group.append(pickerControl, current, clear); input = group;
      } else if (spec.type === 'color') {
        const channels = String(value).split(/\s+/).map(Number), group = element('div'); group.className = 'author-color';
        for (let i = 0; i < 3; i++) {
          const channel = element('input'); channel.type = 'number'; channel.min = '0'; channel.max = '1'; channel.step = 'any'; channel.value = channels[i];
          channel.setAttribute('aria-label', `${spec.label} ${['R', 'G', 'B'][i]}`);
          channel.addEventListener('change', () => {
            if (channel.checkValidity && !channel.checkValidity()) return;
            channels[i] = Number(channel.value); void save({ [key]: channels.join(' ') });
          }); group.append(channel);
        }
        input = group;
      } else {
        input = element(spec.type === 'combo' ? 'select' : 'input');
        if (spec.type === 'combo') {
          spec.options.forEach((option, i) => { const node = element('option', option.label); node.value = String(i); input.append(node); });
          input.value = String(spec.options.findIndex((option) => option.value === value));
        } else if (spec.type === 'bool') { input.type = 'checkbox'; input.checked = value; }
        else if (spec.type === 'slider') { input.type = 'number'; input.min = spec.min; input.max = spec.max; input.step = spec.integer ? '1' : 'any'; input.value = value; }
        else { input.type = 'text'; input.maxLength = 1024; input.value = value; }
        input.id = 'cwb-author-input-' + index++; label.htmlFor = input.id;
        input.addEventListener('change', () => {
          if (input.checkValidity && !input.checkValidity()) return;
          const value = spec.type === 'bool' ? input.checked : spec.type === 'slider' ? Number(input.value)
            : spec.type === 'combo' ? spec.options[Number(input.value)]?.value : input.value;
          void save({ [key]: value });
        });
      }
      row.append(label, input, readback); fields.append(row);
    }
    disable(busy);
  };
  const load = async () => {
    if (busy || !selected) return;
    const version = epoch, identity = selected.id;
    setBusy(true); disable(true); paint(status, "textContent", () => t("loadingAuthor"));
    try { const value = await fetchState(identity); if (version === epoch) { confirmed = value; render(); } }
    catch (error) { if (version === epoch) { paint(status, "textContent", () => t("authorLoadFailed")); onError(error); } }
    finally { finishBusy(version); }
  };
  reset.addEventListener('click', () => { void save(null, true); });
  refresh.addEventListener('click', () => { void load(); });
  return {
    select(project) {
      const next = project && ['scene', 'web'].includes(project.type) && project.eligible !== false ? project : null;
      if (next?.id === selected?.id) return Promise.resolve();
      importAbort?.abort(); importAbort = null; committing = false; cancel.hidden = true;
      epoch++; selected = next; confirmed = null; setBusy(false); refreshRequested = false;
      unbind(status, 'textContent');
      status.textContent = '';
      root.hidden = !next; fields.replaceChildren(); disable(false);
      return next ? load() : Promise.resolve();
    },
    refresh: load,
    refreshWhenIdle() {
      if (!selected) return Promise.resolve();
      if (busy) { refreshRequested = true; return Promise.resolve(); }
      return load();
    },
    save,
    saveFile,
    saveDirectory,
    status: () => ({ id: selected?.id ?? null, busy, values: confirmed ? { ...confirmed.values } : null, live: confirmed?.live }),
  };
}
