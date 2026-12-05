/**
 * UI 基础层：原生弹窗 / Toast / 焦点管理（替代 Bootstrap 5 的 Modal、Toast）
 *
 * 用法：
 *   ui.modal(el)             -> { show(), hide(), toggle() }（保留原 bootstrap.Modal 用法）
 *   ui.open(idOrEl) / ui.close(idOrEl)
 *   ui.toast(message, type, delay)
 *
 * 标记：
 *   data-ui-open="#modalId"  点击打开
 *   data-ui-close            点击关闭（弹窗内任意元素）
 *   data-bs-target / data-bs-dismiss 兼容保留（外部脚本/技能仍按它们点按钮）
 *
 * 事件：show.ui.modal / shown.ui.modal / hide.ui.modal / hidden.ui.modal
 */
(function () {
    'use strict';

    if (window.ui && window.ui.__ready) return;

    const modalInstances = new WeakMap();
    const activeModals = [];
    let lastFocused = null;

    /* ---------------- 弹窗 ---------------- */
    function getFocusable(root) {
        return [...root.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )].filter((el) => el.offsetParent !== null || el === document.activeElement);
    }

    function lockScroll() {
        document.body.classList.add('ui-modal-open');
    }

    function unlockScroll() {
        if (activeModals.length === 0) document.body.classList.remove('ui-modal-open');
    }

    function createModal(element) {
        if (!element) return null;
        if (modalInstances.has(element)) return modalInstances.get(element);

        const api = {
            element,
            isShown() { return element.classList.contains('show'); },
            show() {
                if (api.isShown()) return;
                lastFocused = document.activeElement;
                element.style.display = 'flex';
                element.setAttribute('aria-modal', 'true');
                element.removeAttribute('aria-hidden');
                element.classList.add('show');

                const backdrop = document.createElement('div');
                backdrop.className = 'ui-modal-backdrop';
                backdrop.addEventListener('click', () => api.hide());
                element.__backdrop = backdrop;
                document.body.appendChild(backdrop);

                activeModals.push(api);
                lockScroll();
                element.dispatchEvent(new CustomEvent('show.ui.modal', { bubbles: true }));
                requestAnimationFrame(() => {
                    const enterSelector = element.getAttribute('data-ui-enter');
                    const enterTarget = enterSelector
                        ? (enterSelector.startsWith('#') ? document.getElementById(enterSelector.slice(1)) : element.querySelector(enterSelector))
                        : null;
                    const focusable = getFocusable(element);
                    const firstInput = focusable.find((el) => /^(input|textarea|select)$/i.test(el.tagName));
                    const focusTarget = firstInput || enterTarget || focusable[0];
                    if (focusTarget) focusTarget.focus();
                    element.dispatchEvent(new CustomEvent('shown.ui.modal', { bubbles: true }));
                });
            },
            hide() {
                if (!api.isShown()) return;
                element.dispatchEvent(new CustomEvent('hide.ui.modal', { bubbles: true }));
                element.classList.remove('show');
                element.style.display = 'none';
                element.setAttribute('aria-hidden', 'true');
                element.removeAttribute('aria-modal');
                if (element.__backdrop) {
                    element.__backdrop.remove();
                    element.__backdrop = null;
                }
                const index = activeModals.indexOf(api);
                if (index >= 0) activeModals.splice(index, 1);
                unlockScroll();
                if (lastFocused && typeof lastFocused.focus === 'function') {
                    lastFocused.focus();
                }
                element.dispatchEvent(new CustomEvent('hidden.ui.modal', { bubbles: true }));
            },
            toggle() {
                api.isShown() ? api.hide() : api.show();
            },
        };

        // 点击关闭按钮 / 遮罩区域
        element.addEventListener('click', (event) => {
            if (event.target.closest('[data-ui-close], [data-bs-dismiss="modal"]')) {
                event.preventDefault();
                api.hide();
                return;
            }
            if (event.target === element && element.getAttribute('data-ui-backdrop') !== 'static') api.hide();
        });

        // ESC 关闭 + Tab 焦点循环
        element.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                api.hide();
                return;
            }
            if (event.key === 'Enter') {
                const tag = (event.target && event.target.tagName ? event.target.tagName : '').toLowerCase();
                if (tag !== 'input' && tag !== 'select') return;
                const selector = element.getAttribute('data-ui-enter');
                if (!selector) return;
                const submit = selector.startsWith('#')
                    ? document.getElementById(selector.slice(1))
                    : element.querySelector(selector);
                if (submit && !submit.disabled) {
                    event.preventDefault();
                    submit.click();
                }
            }
            if (event.key === 'Tab') {
                const focusable = getFocusable(element);
                if (focusable.length === 0) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        });

        element.style.display = '';
        modalInstances.set(element, api);
        return api;
    }

    function resolve(target) {
        if (!target) return null;
        if (typeof target === 'string') {
            return document.getElementById(target.replace(/^#/, ''));
        }
        return target;
    }

    function open(target) {
        const element = resolve(target);
        if (!element) return null;
        return createModal(element).show();
    }

    function close(target) {
        const element = resolve(target);
        if (!element) return;
        const instance = modalInstances.get(element) || createModal(element);
        if (instance) instance.hide();
    }

    // 事件委托：data-ui-open / 兼容 data-bs-toggle + data-bs-target
    document.addEventListener('click', (event) => {
        const opener = event.target.closest('[data-ui-open]');
        if (opener) {
            event.preventDefault();
            open(opener.getAttribute('data-ui-open'));
            return;
        }
        const legacy = event.target.closest('[data-bs-toggle="modal"][data-bs-target]');
        if (legacy) {
            event.preventDefault();
            open(legacy.getAttribute('data-bs-target'));
        }
    });

    /* ---------------- Toast ---------------- */
    let toastContainer = null;

    function ensureToastContainer() {
        toastContainer = document.querySelector('.toast-container');
        if (!toastContainer) {
            toastContainer = document.createElement('div');
            toastContainer.className = 'toast-container';
            document.body.appendChild(toastContainer);
        }
        return toastContainer;
    }

    function toast(message, type = 'info', delay = 2200) {
        const container = ensureToastContainer();
        const el = document.createElement('div');
        el.className = 'toast ui-toast-' + (type === 'error' ? 'danger' : type);
        el.setAttribute('role', 'status');
        el.innerHTML = '<div class="toast-body"></div><button type="button" class="ui-toast-close" aria-label="关闭">×</button>';
        el.querySelector('.toast-body').textContent = String(message ?? '');
        const remove = () => {
            el.classList.remove('show');
            setTimeout(() => el.remove(), 220);
        };
        el.querySelector('.ui-toast-close').addEventListener('click', remove);
        container.appendChild(el);
        requestAnimationFrame(() => el.classList.add('show'));
        const timer = setTimeout(remove, Math.max(800, Number(delay) || 2200));
        el.addEventListener('mouseenter', () => clearTimeout(timer));
        return el;
    }

    window.ui = {
        __ready: true,
        modal: createModal,
        open,
        close,
        toast,
    };
})();
