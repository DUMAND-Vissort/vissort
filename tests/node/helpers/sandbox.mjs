// Песочница для Node-тестов: грузит браузерные IIFE-модули (vissort-core.js,
// vissort-stimulus.js, player-engine.js) в vm-контекст с заглушками браузера.
// Модули в проекте — IIFE, вешающие себя на window, поэтому в песочнице
// window === глобальный объект контекста.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export function createSandbox(opts = {}) {
    const clock = { now: opts.now || 0 };
    const rafs = new Map();
    const timers = new Map();
    let nextId = 1;

    function schedule(fn, ms) {
        const id = nextId++;
        timers.set(id, { fn, at: clock.now + (ms || 0) });
        return id;
    }
    function cancel(id) {
        timers.delete(id);
    }
    function raf(fn) {
        const id = nextId++;
        rafs.set(id, fn);
        return id;
    }
    function cancelRaf(id) {
        rafs.delete(id);
    }

    const sandbox = {
        console,
        Math,
        Number,
        String,
        Array,
        Object,
        Boolean,
        JSON,
        Date,
        isFinite,
        isNaN,
        parseFloat,
        parseInt,
        TextEncoder,
        devicePixelRatio: opts.dpr || 1,
        VLog: { log() {}, warn() {}, error() {}, debug() {} },
        navigator: { userAgent: 'node-test' },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        performance: { now: () => clock.now },
        requestAnimationFrame: raf,
        cancelAnimationFrame: cancelRaf,
        setTimeout: schedule,
        clearTimeout: cancel,
        document: {
            body: { style: {} },
            createElement: () => ({ style: {}, textContent: '', innerHTML: '' }),
            querySelector: () => null,
            querySelectorAll: () => [],
            getElementById: () => null
        }
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;

    const ctx = vm.createContext(sandbox);

    function load(file) {
        const code = readFileSync(path.join(ROOT, file), 'utf8');
        vm.runInContext(code, ctx, { filename: file });
        return api;
    }

    // Выполнить все накопленные rAF-кадры один раз.
    function flushRaf() {
        const entries = Array.from(rafs.entries());
        rafs.clear();
        entries.forEach(([, fn]) => fn(clock.now));
        return entries.length;
    }

    // Привести значение к «своему» виду: объекты, созданные внутри vm-контекста,
    // имеют чужие прототипы и не проходят assert.deepStrictEqual против литералов теста.
    function plain(v) {
        return v === undefined ? v : JSON.parse(JSON.stringify(v));
    }

    // Прокрутить время вперёд: сначала таймеры, затем rAF-кадры.
    function advance(ms, step = 16) {
        const target = clock.now + ms;
        while (clock.now < target) {
            clock.now = Math.min(target, clock.now + step);
            for (const [id, t] of Array.from(timers.entries())) {
                if (t.at <= clock.now) {
                    timers.delete(id);
                    t.fn();
                }
            }
            flushRaf();
        }
        return clock.now;
    }

    const api = {
        sandbox,
        ctx,
        clock,
        schedule,
        cancel,
        raf,
        cancelRaf,
        flushRaf,
        advance,
        plain,
        load,
        loadCore() {
            return load('vissort-core.js');
        },
        loadStimulus() {
            return load('vissort-stimulus.js');
        },
        loadEngine() {
            return load('player-engine.js');
        }
    };
    return api;
}
