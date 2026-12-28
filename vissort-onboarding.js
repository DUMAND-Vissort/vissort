// ============================================================
// vissort-onboarding.js
// Мастер первичной настройки: калибровка экрана и камеры.
// Показывается один раз на устройство.
// Требует: vissort-device.js, face-api (уже на странице)
// ============================================================
(function installOnboarding(global) {
    'use strict';

    function _alert(msg) {
        if (global.VissortDialog && global.VissortDialog.alert) {
            global.VissortDialog.alert(msg);
        } else {
            alert(msg);
        }
    }
    async function _confirm(msg) {
        if (global.VissortDialog && global.VissortDialog.confirm) {
            return await global.VissortDialog.confirm(msg);
        }
        return confirm(msg);
    }

    let Device = null;
    function ensureDevice() {
        Device = global.VissortDevice;
        return Device;
    }

    let client = null;
    let userId = null;
    let onDone = null;
    let modal = null;
    let step = 1;
    let ppiValue = null;
    let focalValue = null;
    let videoStream = null;
    let faceCheckInterval = null;
    let faceLoopStopped = false;

    function createModal() {
        const m = document.createElement('div');
        m.id = 'vissort-onboarding';
        m.style.cssText =
            'position:fixed;inset:0;background:rgba(11,11,18,0.96);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;font-family:"Segoe UI",Tahoma,sans-serif;color:#e8e8f0;';
        m.innerHTML =
            '<div style="max-width:560px;width:100%;background:#1e1e24;border-radius:14px;border:1px solid #3f3f46;padding:32px;"><div id="ob-progress" style="font-size:12px;color:#94a3b8;margin-bottom:8px;"></div><div id="ob-content"></div></div>';
        document.body.appendChild(m);
        return m;
    }

    function renderStep() {
        const content = document.getElementById('ob-content');
        const progress = document.getElementById('ob-progress');
        if (!content) return;

        if (step === 1) {
            progress.textContent = 'Шаг 1 из 2 — калибровка экрана';
            content.innerHTML = [
                '<h2 style="font-size:20px;margin:0 0 8px;">📐 Калибровка экрана</h2>',
                '<p style="color:#94a3b8;font-size:14px;margin:0 0 20px;">Измерьте длину красной полосы линейкой в миллиметрах.</p>',
                '<div style="margin:20px 0;padding:15px 0;background:#0b0b0d;border-radius:6px;text-align:center;">',
                '<div style="width:400px;height:30px;background:#ff0000;margin:0 auto;max-width:100%;"></div>',
                '<div style="color:#888;font-size:11px;margin-top:6px;">← 400 пикселей →</div>',
                '</div>',
                '<label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">Длина в мм</label>',
                '<input type="number" id="ob-mm" value="106" min="5" max="500" step="0.5" style="width:100%;padding:10px;background:#0b0b0f;border:1px solid #2a2a35;border-radius:6px;color:#fff;font-size:16px;box-sizing:border-box;">',
                '<div style="margin-top:10px;font-size:12px;color:#22c55e;">PPI: <b id="ob-ppi">—</b></div>',
                '<div style="margin-top:24px;display:flex;justify-content:space-between;gap:10px;">',
                '<button id="ob-skip-1" onclick="window.Onboarding && window.Onboarding.skip && window.Onboarding.skip()" style="padding:10px 20px;background:transparent;color:#94a3b8;border:1px solid #3f3f46;border-radius:8px;font-size:14px;cursor:pointer;">Пропустить всё</button>',
                '<button id="ob-next" style="padding:10px 24px;background:#0ea5e9;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer;">Далее →</button>',
                '</div>'
            ].join('');

            const mmInput = document.getElementById('ob-mm');
            const ppiEl = document.getElementById('ob-ppi');
            const recalc = () => {
                const mm = parseFloat(mmInput.value) || 0;
                if (mm <= 0) {
                    ppiEl.textContent = '—';
                    return;
                }
                ppiEl.textContent = Math.round((400 * (window.devicePixelRatio || 1) * 25.4) / mm);
            };
            mmInput.addEventListener('input', recalc);
            recalc();

            document.getElementById('ob-next').addEventListener('click', () => {
                const mm = parseFloat(mmInput.value) || 0;
                if (mm < 5 || mm > 500) {
                    _alert('Введите длину 5–500 мм');
                    return;
                }
                ppiValue = Math.round((400 * (window.devicePixelRatio || 1) * 25.4) / mm);
                step = 2;
                renderStep();
            });
        } else if (step === 2) {
            progress.textContent = 'Шаг 2 из 2 — калибровка камеры';
            content.innerHTML = [
                '<h2 style="font-size:20px;margin:0 0 8px;">🎥 Калибровка камеры</h2>',
                '<p style="color:#94a3b8;font-size:14px;margin:0 0 16px;">Сядьте примерно на <b>1 метр</b> от экрана. Смотрите прямо в камеру.</p>',
                '<div style="position:relative;width:100%;max-width:400px;margin:0 auto;">',
                '<video id="ob-video" autoplay muted playsinline style="width:100%;border-radius:8px;background:#000;display:block;"></video>',
                '<div id="ob-face" style="position:absolute;top:8px;left:8px;padding:4px 10px;background:rgba(0,0,0,0.7);border-radius:4px;font-size:12px;">Проверка…</div>',
                '</div>',
                '<div style="margin-top:16px;font-size:12px;color:#94a3b8;text-align:center;">Расстояние до камеры: <b style="color:#fff;">1.00 м</b></div>',
                '<div style="margin-top:24px;display:flex;justify-content:space-between;gap:10px;">',
                '<button id="ob-back" style="padding:10px 20px;background:transparent;color:#94a3b8;border:1px solid #3f3f46;border-radius:8px;font-size:14px;cursor:pointer;">← Назад</button>',
                '<div style="display:flex;gap:8px;">',
                '<button id="ob-skip-2" style="padding:10px 20px;background:transparent;color:#94a3b8;border:1px solid #3f3f46;border-radius:8px;font-size:14px;cursor:pointer;">Пропустить</button>',
                '<button id="ob-done" disabled style="padding:10px 24px;background:#10b981;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer;opacity:0.5;">Готово</button>',
                '</div>',
                '</div>'
            ].join('');

            startCameraForOnboarding();

            function skipOnboarding() {
                try {
                    if (typeof stopCamera === 'function') stopCamera();
                    sessionStorage.setItem('vissort_onboarding_skipped', '1');
                    const old = document.getElementById('vissort-onboarding');
                    if (old) old.remove();
                    modal = null;
                    if (typeof onDone === 'function') onDone({ skipped: true });
                } catch (e) {
                    console.warn('[onboarding] skip error:', e);
                }
            }
            const skip1 = document.getElementById('ob-skip-1');
            if (skip1) skip1.addEventListener('click', skipOnboarding);
            const skip2 = document.getElementById('ob-skip-2');
            if (skip2) skip2.addEventListener('click', skipOnboarding);
            document.getElementById('ob-back').addEventListener('click', () => {
                stopCamera();
                step = 1;
                renderStep();
            });
            document.getElementById('ob-done').addEventListener('click', finishOnboarding);
        }
    }

    async function startCameraForOnboarding() {
        try {
            videoStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } }
            });
            const v = document.getElementById('ob-video');
            if (!v) {
                // Пока шёл getUserMedia, мастер успели закрыть/вернуть на шаг 1 —
                // поток больше не нужен, иначе камера останется висеть включённой.
                if (videoStream) videoStream.getTracks().forEach((t) => t.stop());
                videoStream = null;
                return;
            }
            v.srcObject = videoStream;
            await v.play();
            const faceEl = document.getElementById('ob-face');
            const doneBtn = document.getElementById('ob-done');

            const faceApiReady = await waitForFaceApi();
            if (!faceApiReady) {
                // Раньше здесь навсегда оставалось «Проверка…»: detectSingleFace падал,
                // ошибка глушилась пустым catch, и мастер выглядел зависшим.
                faceEl.textContent = '❌ Модель лица не загрузилась';
                faceEl.style.color = '#ef4444';
                return;
            }

            // Последовательный цикл (а не setInterval): детекция на CPU-бэкенде идёт
            // сотни миллисекунд, при setInterval запросы накладывались друг на друга
            // и очередь росла — «Проверка…» висела бесконечно.
            faceLoopStopped = false;
            const checkFace = async () => {
                if (faceLoopStopped || !document.getElementById('ob-video')) return;
                if (v.videoWidth) {
                    try {
                        const det = await faceapi
                            .detectSingleFace(
                                v,
                                new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })
                            )
                            .withFaceLandmarks();
                        if (faceLoopStopped) return;
                        if (det && det.landmarks) {
                            const le = det.landmarks.getLeftEye();
                            const re = det.landmarks.getRightEye();
                            const lc = { x: (le[0].x + le[3].x) / 2, y: (le[0].y + le[3].y) / 2 };
                            const rc = { x: (re[0].x + re[3].x) / 2, y: (re[0].y + re[3].y) / 2 };
                            const ipd = Math.hypot(rc.x - lc.x, rc.y - lc.y);
                            if (ipd > 10) {
                                faceEl.textContent = '✅ Лицо найдено';
                                faceEl.style.color = '#22c55e';
                                focalValue = (ipd * 1000) / 63;
                                doneBtn.disabled = false;
                                doneBtn.style.opacity = '1';
                            }
                        } else {
                            faceEl.textContent = '❌ Нет лица';
                            faceEl.style.color = '#ef4444';
                            doneBtn.disabled = true;
                            doneBtn.style.opacity = '0.5';
                        }
                    } catch (_) {}
                }
                if (!faceLoopStopped) faceCheckInterval = setTimeout(checkFace, 500);
            };
            faceCheckInterval = setTimeout(checkFace, 500);
        } catch (e) {
            _alert('Не удалось включить камеру: ' + e.message);
        }
    }

    async function waitForFaceApi() {
        let tries = 0;
        while ((typeof faceapi === 'undefined' || !faceapi.nets) && tries < 40) {
            await new Promise((r) => setTimeout(r, 250));
            tries++;
        }
        if (typeof faceapi === 'undefined' || !faceapi.nets) return false;
        try {
            if (faceapi.tf) {
                await faceapi.tf.setBackend('cpu');
                await faceapi.tf.ready();
            }
            const M = '/models';
            await faceapi.nets.tinyFaceDetector.loadFromUri(M);
            await faceapi.nets.faceLandmark68Net.loadFromUri(M);
            return true;
        } catch (e) {
            VLog.warn('[onboarding] face-api:', e);
            return false;
        }
    }

    function stopCamera() {
        faceLoopStopped = true;
        if (faceCheckInterval) {
            clearTimeout(faceCheckInterval);
            faceCheckInterval = null;
        }
        if (videoStream) {
            videoStream.getTracks().forEach((t) => t.stop());
            videoStream = null;
        }
    }

    async function finishOnboarding() {
        if (!ppiValue || !focalValue) return;
        stopCamera();

        const fp = sessionStorage.getItem('vissort_fp');
        const data = { ppi: ppiValue, focalLengthPx: focalValue };

        if (fp) Device.saveLocal(fp, data);
        Device.apply(data);
        // Плеер держит PPI и фокусное в PlayerState с момента загрузки страницы —
        // без синхронизации перекалибровка не действовала до перезагрузки.
        if (global.PlayerState) {
            global.PlayerState.screenPPI = data.ppi;
            global.PlayerState.focalLengthPx = data.focalLengthPx;
        }

        if (client && userId && fp) {
            await Device.saveCloud(client, userId, fp, data);
        }

        if (modal) modal.remove();
        modal = null;

        if (typeof onDone === 'function') onDone(data);
    }

    async function start(opts) {
        ensureDevice();
        client = opts.client;
        userId = opts.userId;
        onDone = opts.onDone;

        // Пользователь уже нажал «Пропустить» в этой сессии — не мучаем
        if (sessionStorage.getItem('vissort_onboarding_skipped') === '1') {
            if (typeof onDone === 'function') onDone({ skipped: true });
            return;
        }

        if (Device.hasCalibrationForCurrent()) {
            if (typeof onDone === 'function') onDone();
            return;
        }

        let fp = sessionStorage.getItem('vissort_fp') || localStorage.getItem('vissort_fp_persist');
        if (fp && !sessionStorage.getItem('vissort_fp')) {
            sessionStorage.setItem('vissort_fp', fp);
        }

        if (client && userId) {
            const cloudData = await Device.loadCloudByFingerprint(client, userId, fp);
            if (cloudData) {
                Device.apply({ ppi: cloudData.ppi, focalLengthPx: cloudData.focal_length_px });
                if (fp)
                    Device.saveLocal(fp, { ppi: cloudData.ppi, focalLengthPx: cloudData.focal_length_px });
                if (typeof onDone === 'function') onDone();
                return;
            }
        }

        step = 1;
        modal = createModal();
        renderStep();
    }

    async function restart(cb) {
        ensureDevice();
        if (typeof cb === 'function') onDone = cb;
        // Сброс флага сессии «Пропустить»
        sessionStorage.removeItem('vissort_onboarding_skipped');
        // Сброс локальной калибровки для текущего устройства+пользователя
        if (Device && typeof Device.clearCurrent === 'function') {
            Device.clearCurrent();
        }
        // Гасим собственный цикл детекции и поток, если прошлый мастер ещё работал
        stopCamera();
        // Значения прошлого прохождения не должны включать «Готово» в новом
        ppiValue = null;
        focalValue = null;
        // Удаляем старую модалку если висит
        const oldModal = document.getElementById('vissort-onboarding');
        if (oldModal) oldModal.remove();
        modal = null;
        step = 1;
        // Открываем заново
        modal = createModal();
        renderStep();
    }

    global.Onboarding = {
        start,
        restart,
        skip: function () {
            stopCamera();
            const old = document.getElementById('vissort-onboarding');
            if (old) old.remove();
            modal = null;
            if (typeof onDone === 'function') onDone({ skipped: true });
        }
    };
    VLog.log('[onboarding] модуль установлен');
})(window);