// ==UserScript==
// @name         Z.ai Chat - Prepend Chat Title to Tab Title
// @namespace    https://github.com/endolith/Z-ai-Chat-Tab-Title
// @version      1.0.2
// @description  Prepends the active conversation title to the browser tab title on chat.z.ai (e.g. "Chat Title - Z.ai")
// @author       endolith
// @match        https://chat.z.ai/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=chat.z.ai
// @license      MIT
// @homepageURL  https://github.com/endolith/Z-ai-Chat-Tab-Title
// @supportURL   https://github.com/endolith/Z-ai-Chat-Tab-Title/issues
// @downloadURL  https://raw.githubusercontent.com/endolith/Z-ai-Chat-Tab-Title/master/chat-z-ai-tab-title.user.js
// @updateURL    https://raw.githubusercontent.com/endolith/Z-ai-Chat-Tab-Title/master/chat-z-ai-tab-title.user.js
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    /**
     * Configuration options
     */
    const CONFIG = {
        // Fallback base title if none is detected from the page
        defaultBaseTitle: 'Z.ai',
        // Separator between the chat title and the base title (e.g. " - " or " | ")
        separator: ' - ',
        // Debounce delay (in ms) to avoid thrashing during rapid DOM updates
        debounceMs: 50,
        // Polling fallback interval (in ms) as a safety net
        pollIntervalMs: 1500,
    };

    let baseTitle = CONFIG.defaultBaseTitle;
    let lastAppliedTitle = '';
    let debounceTimer = null;
    const titleCache = new Map();

    /**
     * Extracts the chat ID from the current URL (e.g., /c/[chat-id])
     */
    function getChatIdFromUrl() {
        const match = window.location.pathname.match(/\/c\/([^/?#]+)/);
        return match ? match[1] : null;
    }

    /**
     * Cleans up whitespace and newlines from extracted text
     */
    function cleanText(text) {
        if (!text) return '';
        return text.replace(/\s+/g, ' ').trim();
    }

    /**
     * Extracts the active chat title from the Z.ai sidebar DOM
     */
    function extractChatTitle() {
        const chatId = getChatIdFromUrl();

        // 1. Direct selectors for the selected chat item text.
        // The sidebar markup changed: items are now <li> rows inside
        // .AgentChatList and the active row is marked with data-active="true"
        // (shadcn's SidebarMenuButton renders data-active="false" on inactive
        // rows, so match the value, not just the attribute). Older markup used
        // data-selected / aria-selected. The title lives in `.truncate`.
        const activeSelectors = [
            '.AgentChatList [data-active="true"] .truncate',
            '.AgentChatList [data-active="true"] [dir="auto"]',
            '#sidebar [data-active="true"] .truncate',
            '#sidebar [data-active="true"] [dir="auto"]',
            'button[data-active="true"] .truncate',
            'button[data-active="true"] [dir="auto"]',
            '[data-active="true"] .truncate',
            '[data-active="true"] [dir="auto"]',
            '.AgentChatList [data-active]:not([data-active="false"]) .truncate',
            '#sidebar [data-active]:not([data-active="false"]) .truncate',
            'button[data-selected="true"] .truncate',
            'button[data-selected="true"] [dir="auto"]',
            '[data-selected="true"] .truncate',
            '[data-selected="true"] [dir="auto"]',
            '[aria-selected="true"] .truncate',
            '[aria-selected="true"] [dir="auto"]',
            '[aria-current="page"] .truncate',
            '[aria-current="page"] [dir="auto"]',
            '.AgentChatList [data-active="true"]',
            '#sidebar [data-active="true"]'
        ];

        for (const selector of activeSelectors) {
            const el = document.querySelector(selector);
            if (el) {
                const text = cleanText(el.textContent);
                if (text) {
                    if (chatId) titleCache.set(chatId, text);
                    return text;
                }
            }
        }

        // 2. If chat ID is in URL, try finding a matching element or link
        if (chatId) {
            const idSelectors = [
                `a[href*="/c/${chatId}"] [dir="auto"]`,
                `a[href*="/c/${chatId}"] .truncate`,
                `[data-chat-id="${chatId}"] [dir="auto"]`,
                `[data-id="${chatId}"] [dir="auto"]`,
                `a[href*="/c/${chatId}"]`
            ];

            for (const selector of idSelectors) {
                const el = document.querySelector(selector);
                if (el) {
                    const text = cleanText(el.textContent);
                    if (text) {
                        titleCache.set(chatId, text);
                        return text;
                    }
                }
            }

            // Fallback to cached title for this chat ID if already known
            if (titleCache.has(chatId)) {
                return titleCache.get(chatId);
            }
        }

        // 3. Fallback: inspect any selected container element and strip nested menu buttons
        const activeContainer = document.querySelector(
            'button[data-selected="true"], [data-selected="true"], ' +
            '[aria-selected="true"], [aria-current="page"], ' +
            '.AgentChatList [data-active="true"], #sidebar [data-active="true"], ' +
            '.AgentChatList [data-active]:not([data-active="false"]), ' +
            '#sidebar [data-active]:not([data-active="false"])'
        );
        if (activeContainer) {
            const clone = activeContainer.cloneNode(true);
            // Remove dropdown menu triggers, buttons, and icons
            const ignoreElements = clone.querySelectorAll('.chatItemMenu, button, svg, [role="button"], [data-dropdown-menu-trigger]');
            ignoreElements.forEach(el => el.remove());

            const text = cleanText(clone.textContent);
            if (text) {
                if (chatId) titleCache.set(chatId, text);
                return text;
            }
        }

        return null;
    }

    /**
     * Determines the desired tab title and updates document.title
     */
    function updateTabTitle() {
        const chatId = getChatIdFromUrl();
        const chatTitle = extractChatTitle();

        // Dynamically capture the base title from the page if not already modified
        if (document.title && !document.title.includes(CONFIG.separator)) {
            const trimmed = document.title.trim();
            if (trimmed && trimmed !== lastAppliedTitle) {
                baseTitle = trimmed;
            }
        }

        let desiredTitle;
        if (chatTitle) {
            desiredTitle = `${chatTitle}${CONFIG.separator}${baseTitle}`;
        } else if (chatId && titleCache.has(chatId)) {
            desiredTitle = `${titleCache.get(chatId)}${CONFIG.separator}${baseTitle}`;
        } else {
            desiredTitle = baseTitle;
        }

        if (document.title !== desiredTitle) {
            lastAppliedTitle = desiredTitle;
            document.title = desiredTitle;
        }
    }

    /**
     * Debounced wrapper for updateTabTitle
     */
    function debouncedUpdate() {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(updateTabTitle, CONFIG.debounceMs);
    }

    /**
     * Observes changes to <title> to prevent SPA routing resets
     */
    function initTitleObserver() {
        const target = document.querySelector('title') || document.head;
        if (!target) return;

        const titleObserver = new MutationObserver(() => {
            if (document.title !== lastAppliedTitle) {
                updateTabTitle();
            }
        });

        titleObserver.observe(target, {
            subtree: true,
            characterData: true,
            childList: true
        });
    }

    /**
     * Observes DOM mutations in the sidebar and document body
     */
    function initDomObserver() {
        const root = document.body || document.documentElement;
        if (!root) return;

        const bodyObserver = new MutationObserver((mutations) => {
            let relevant = false;
            for (const m of mutations) {
                if (m.target && m.target.nodeType === 1) {
                    const el = m.target;
                    // Check if mutation relates to sidebar, selected attributes, or text
                    if (
                        el.hasAttribute?.('data-active') ||
                        el.hasAttribute?.('data-selected') ||
                        el.hasAttribute?.('aria-selected') ||
                        el.hasAttribute?.('aria-current') ||
                        el.getAttribute?.('dir') === 'auto' ||
                        el.classList?.contains('truncate') ||
                        el.id === 'sidebar' ||
                        el.closest?.('#sidebar')
                    ) {
                        relevant = true;
                        break;
                    }
                }
            }

            if (relevant || mutations.length > 5) {
                debouncedUpdate();
            }
        });

        bodyObserver.observe(root, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['data-active', 'data-selected', 'aria-selected', 'aria-current']
        });
    }

    /**
     * Intercepts SPA history navigation (pushState, replaceState, popstate)
     */
    function setupUrlListeners() {
        const patchHistory = (type) => {
            const original = history[type];
            return function(...args) {
                const result = original.apply(this, args);
                debouncedUpdate();
                return result;
            };
        };

        history.pushState = patchHistory('pushState');
        history.replaceState = patchHistory('replaceState');
        window.addEventListener('popstate', debouncedUpdate);
    }

    /**
     * Main initialization function
     */
    function init() {
        setupUrlListeners();
        initTitleObserver();
        initDomObserver();
        updateTabTitle();
        setInterval(updateTabTitle, CONFIG.pollIntervalMs);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
