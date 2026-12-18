document.addEventListener('DOMContentLoaded', () => {
    // 1. Smooth Navigation & Active Link Highlight
    document.querySelectorAll('.nav-links a').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            const targetId = this.getAttribute('href');
            if (targetId && targetId.startsWith('#')) {
                const targetSection = document.querySelector(targetId);
                if (targetSection) {
                    e.preventDefault();
                    targetSection.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start'
                    });
                    document.querySelectorAll('.nav-links a').forEach(link => link.classList.remove('active'));
                    if (!this.classList.contains('nav-cta-btn')) {
                        this.classList.add('active');
                    }
                }
            }
        });
    });

    // 2. Mobile Menu Toggle
    const navToggle = document.querySelector('.nav-toggle');
    const navLinks = document.querySelector('.nav-links');

    if (navToggle && navLinks) {
        navToggle.addEventListener('click', () => {
            const isExpanded = navLinks.classList.toggle('active');
            navToggle.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
            const icon = navToggle.querySelector('i');
            if (icon) {
                icon.className = isExpanded ? 'fas fa-times' : 'fas fa-bars';
            }
        });

        navLinks.querySelectorAll('a').forEach(link => {
            link.addEventListener('click', () => {
                navLinks.classList.remove('active');
                navToggle.setAttribute('aria-expanded', 'false');
                const icon = navToggle.querySelector('i');
                if (icon) icon.className = 'fas fa-bars';
            });
        });
    }

    // 3. Lead Form Submission (Backend Webhook + Fallback Channels via EfiLeadCapture)
    const initLeadForm = () => {
        const form = document.getElementById('auditoria-form');
        const statusDiv = document.getElementById('form-status');
        const fallbackDiv = document.getElementById('form-fallback-home');
        const phoneInput = document.getElementById('diag-phone');

        if (!form) return;

        let iti = null;
        let itiLoading = false;
        const initIntlTelInput = () => {
            if (!phoneInput || iti || typeof window.intlTelInput === 'undefined') return;
            try {
                iti = window.intlTelInput(phoneInput, {
                    initialCountry: 'cl',
                    separateDialCode: true,
                    placeholderNumberType: 'MOBILE',
                    utilsScript: 'https://cdn.jsdelivr.net/npm/intl-tel-input@24.5.1/build/js/utils.js'
                });
            } catch (err) {
                console.warn('Phone input init warning:', err);
            }
        };
        const loadIntlTelInput = () => {
            if (!phoneInput || iti || itiLoading) return;
            if (typeof window.intlTelInput !== 'undefined') {
                initIntlTelInput();
                return;
            }
            itiLoading = true;
            if (!document.querySelector('link[href*="intlTelInput.css"]')) {
                const css = document.createElement('link');
                css.rel = 'stylesheet';
                css.href = 'https://cdn.jsdelivr.net/npm/intl-tel-input@24.5.1/build/css/intlTelInput.css';
                document.head.appendChild(css);
            }
            const existingScript = document.querySelector('script[src*="intlTelInput.min.js"]');
            if (existingScript) {
                existingScript.addEventListener('load', initIntlTelInput, { once: true });
                return;
            }
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/intl-tel-input@24.5.1/build/js/intlTelInput.min.js';
            script.async = true;
            script.onload = initIntlTelInput;
            script.onerror = () => { itiLoading = false; };
            document.head.appendChild(script);
        };
        if (phoneInput) {
            const observeTarget = document.getElementById('diagnostico') || form;
            if ('IntersectionObserver' in window && observeTarget) {
                const observer = new IntersectionObserver((entries) => {
                    if (entries.some((entry) => entry.isIntersecting)) {
                        loadIntlTelInput();
                        observer.disconnect();
                    }
                }, { rootMargin: '300px' });
                observer.observe(observeTarget);
            }
            form.addEventListener('pointerenter', loadIntlTelInput, { once: true, passive: true });
            form.addEventListener('focusin', loadIntlTelInput, { once: true });
        }

        // Track form_start micro-conversion once per session
        let formStarted = false;
        form.addEventListener('focusin', () => {
            if (!formStarted) {
                formStarted = true;
                window.dataLayer = window.dataLayer || [];
                window.dataLayer.push({
                    'event': 'form_start',
                    'form_id': 'auditoria-form',
                    'form_name': 'Diagnóstico Inicial B2B'
                });
            }
        });

        // Optional "other" custom field reveal
        const setupOtherOption = (selectId, customInputId) => {
            const select = document.getElementById(selectId);
            const customInput = document.getElementById(customInputId);
            if (!select || !customInput) return;

            select.addEventListener('change', (e) => {
                if (e.target.value === 'otro') {
                    customInput.style.display = 'block';
                    customInput.required = true;
                    customInput.focus();
                } else {
                    customInput.style.display = 'none';
                    customInput.required = false;
                }
            });
        };

        setupOtherOption('diag-industry', 'diag-industry-custom');
        setupOtherOption('diag-pain', 'diag-pain-custom');

        const submitBtn = form.querySelector('button[type="submit"]');

        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';

            if (statusDiv) {
                statusDiv.classList.remove('success', 'error');
                statusDiv.textContent = '';
                statusDiv.style.display = 'none';
            }
            if (fallbackDiv) {
                fallbackDiv.classList.remove('visible');
                while (fallbackDiv.firstChild) {
                    fallbackDiv.removeChild(fallbackDiv.firstChild);
                }
            }

            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerHTML = '<span>Enviando solicitud...</span> <i class="fas fa-spinner fa-spin" aria-hidden="true"></i>';
            }

            const formData = new FormData(form);
            const data = Object.fromEntries(formData.entries());

            const painSelect = document.getElementById('diag-pain');
            const industrySelect = document.getElementById('diag-industry');
            const scheduleSelect = document.getElementById('diag-schedule');

            const painLabel = data.pain === 'otro'
                ? (data.pain_custom || 'Otro')
                : (painSelect && painSelect.options[painSelect.selectedIndex] ? painSelect.options[painSelect.selectedIndex].text : (data.pain || 'Diagnóstico general'));

            const industryLabel = data.industry === 'otro'
                ? (data.industry_custom || 'Otro')
                : (industrySelect && industrySelect.options[industrySelect.selectedIndex] ? industrySelect.options[industrySelect.selectedIndex].text : (data.industry || 'No especificado'));

            let schedulePreference = '';
            if (scheduleSelect && scheduleSelect.selectedIndex >= 0) {
                const selectedSchedule = scheduleSelect.options[scheduleSelect.selectedIndex];
                if (selectedSchedule && selectedSchedule.value) {
                    schedulePreference = (selectedSchedule.text || selectedSchedule.value).trim();
                }
            } else if (data.schedule_preference) {
                schedulePreference = String(data.schedule_preference).trim();
            }

            let fullPhone = data.phone || '';
            if (iti && typeof iti.getNumber === 'function') {
                const formatted = iti.getNumber();
                if (formatted) fullPhone = formatted;
            }

            const payload = {
                name: (data.name || '').trim(),
                company: (data.company || '').trim(),
                email: (data.email || '').trim(),
                phone: String(fullPhone).trim(),
                pain: String(painLabel).trim(),
                industry: String(industryLabel).trim(),
                schedule_preference: schedulePreference,
                message: (data.message || '').trim(),
                source: 'Home - Diagnóstico Inicial',
                form_id: 'auditoria-form',
                form_name: 'Diagnóstico Inicial B2B',
                event_category: 'diagnostic_form',
                event_label: data.pain || 'general'
            };

            let res;
            try {
                if (!window.EfiLeadCapture || typeof window.EfiLeadCapture.submitLead !== 'function') {
                    throw new Error('Módulo de captura no disponible.');
                }
                res = await window.EfiLeadCapture.submitLead(payload);
            } catch (err) {
                res = {
                    ok: false,
                    error: (err && err.message) ? err.message : 'Error de conexión al enviar la solicitud.'
                };
            }

            if (res && res.ok) {
                if (statusDiv) {
                    statusDiv.textContent = `¡Solicitud registrada! Folio ${res.folio}. Redirigiendo...`;
                    statusDiv.classList.remove('error');
                    statusDiv.classList.add('success');
                    statusDiv.style.display = 'block';
                }
                setTimeout(() => {
                    window.location.href = '/gracias.html';
                }, 400);
                return;
            }

            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = originalBtnHtml;
            }

            if (statusDiv) {
                statusDiv.classList.remove('success');
                statusDiv.textContent = 'No se pudo completar el envío automático. Puedes enviarnos tu solicitud por WhatsApp o correo aquí abajo.';
                statusDiv.classList.add('error');
                statusDiv.style.display = 'block';
            }

            if (window.EfiLeadCapture && typeof window.EfiLeadCapture.renderFallbackError === 'function') {
                window.EfiLeadCapture.renderFallbackError(fallbackDiv || statusDiv, res);
            }
        });
    };

    // 4. Clean Analytics & Micro-conversion Tracking
    const initTracking = () => {
        const whatsappLinks = document.querySelectorAll('a[href*="wa.me"], a.whatsapp-float');
        whatsappLinks.forEach(link => {
            link.addEventListener('click', () => {
                const location = link.getAttribute('data-cta-location') ||
                    (link.classList.contains('whatsapp-float') ? 'floating_button' : 'inline_cta');
                window.dataLayer = window.dataLayer || [];
                window.dataLayer.push({
                    'event': 'click_whatsapp',
                    'event_category': 'micro_conversion',
                    'cta_location': location
                });
            });
        });

        const emailLinks = document.querySelectorAll('a[href^="mailto:"]');
        emailLinks.forEach(link => {
            link.addEventListener('click', () => {
                window.dataLayer = window.dataLayer || [];
                window.dataLayer.push({
                    'event': 'click_email',
                    'event_category': 'micro_conversion'
                });
            });
        });
    };

    // 5. Interactive Services / Scenarios Tab Switcher
    const initServiceTabs = () => {
        const tabBtns = document.querySelectorAll('.services-tab-btn');
        const tabPanels = document.querySelectorAll('.services-tab-panel');

        if (!tabBtns.length || !tabPanels.length) return;

        tabBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const targetId = btn.getAttribute('data-target');
                tabBtns.forEach(b => b.classList.remove('active'));
                tabPanels.forEach(p => p.classList.remove('active'));

                btn.classList.add('active');
                const targetPanel = document.getElementById(targetId);
                if (targetPanel) {
                    targetPanel.classList.add('active');
                }
            });
        });
    };

    initLeadForm();
    initTracking();
    initServiceTabs();
});
