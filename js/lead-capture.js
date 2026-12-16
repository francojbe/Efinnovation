(function (window, document) {
    'use strict';

    window.EFI_CONFIG = {
        WEBHOOK_URL: '/api/webhook/web-lead',
        BOOKING_URL: 'https://calendly.com/franco-blanco-efinnovation/30min',
        WHATSAPP_NUMBER: '56974263408',
        CONTACT_EMAIL: 'contacto@efinnovation.cl',
        TIMEOUT_MS: 12000
    };

    function getConfig() {
        return window.EFI_CONFIG || {};
    }

    function getUtmParams() {
        var result = {
            utm_source: '',
            utm_medium: '',
            utm_campaign: ''
        };
        try {
            var search = window.location && window.location.search ? window.location.search : '';
            if (!search) return result;
            var params = new URLSearchParams(search);
            result.utm_source = params.get('utm_source') || '';
            result.utm_medium = params.get('utm_medium') || '';
            result.utm_campaign = params.get('utm_campaign') || '';
        } catch (_) {}
        return result;
    }

    function formatToolContext(ctx) {
        if (!ctx) return '';
        if (typeof ctx === 'string') return ctx.trim();
        if (typeof ctx === 'object') {
            try {
                return Object.keys(ctx)
                    .filter(function (k) {
                        return ctx[k] !== undefined && ctx[k] !== null && ctx[k] !== '';
                    })
                    .map(function (k) {
                        return k + ': ' + String(ctx[k]);
                    })
                    .join(' | ');
            } catch (_) {
                return '';
            }
        }
        return String(ctx);
    }

    function buildLeadSummary(payload) {
        var p = payload || {};
        var lines = ['Hola Franco (Efinnovation), solicito un diagnóstico inicial:'];
        var details = [];

        if (p.folio) details.push('• Folio: ' + String(p.folio).trim());
        if (p.name) details.push('• Nombre: ' + String(p.name).trim());
        if (p.company) details.push('• Empresa/Cargo: ' + String(p.company).trim());
        if (p.email) details.push('• Correo: ' + String(p.email).trim());
        if (p.phone) details.push('• Teléfono: ' + String(p.phone).trim());
        if (p.pain) details.push('• Prioridad: ' + String(p.pain).trim());
        if (p.industry) details.push('• Tamaño/Rubro: ' + String(p.industry).trim());
        if (p.schedule_preference) details.push('• Preferencia horaria: ' + String(p.schedule_preference).trim());

        var toolCtx = formatToolContext(p.tool_context);
        if (toolCtx) details.push('• Contexto de herramienta: ' + toolCtx);

        if (p.source) details.push('• Origen: ' + String(p.source).trim());
        if (p.message) details.push('• Mensaje: ' + String(p.message).trim());

        if (details.length > 0) {
            lines.push('');
            lines = lines.concat(details);
        }
        return lines.join('\n');
    }

    function buildWhatsAppUrl(summaryText) {
        var cfg = getConfig();
        var rawNumber = cfg.WHATSAPP_NUMBER || '56974263408';
        var cleanNumber = String(rawNumber).replace(/\D/g, '') || '56974263408';
        return 'https://wa.me/' + cleanNumber + '?text=' + encodeURIComponent(summaryText || '');
    }

    function buildMailtoUrl(subject, summaryText) {
        var cfg = getConfig();
        var email = cfg.CONTACT_EMAIL || 'contacto@efinnovation.cl';
        var resolvedSubject = subject || 'Solicitud de diagnóstico - Efinnovation';
        return 'mailto:' + email + '?subject=' + encodeURIComponent(resolvedSubject) + '&body=' + encodeURIComponent(summaryText || '');
    }

    async function submitLead(payload) {
        var cfg = getConfig();
        var srcPayload = payload && typeof payload === 'object' ? payload : {};
        var utms = getUtmParams();

        var enriched = Object.assign({}, srcPayload, {
            page_url: srcPayload.page_url || (window.location ? window.location.href : ''),
            utm_source: srcPayload.utm_source || utms.utm_source,
            utm_medium: srcPayload.utm_medium || utms.utm_medium,
            utm_campaign: srcPayload.utm_campaign || utms.utm_campaign
        });

        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timeoutMs = Number(cfg.TIMEOUT_MS) > 0 ? Number(cfg.TIMEOUT_MS) : 12000;
        var timerId = controller
            ? setTimeout(function () { controller.abort(); }, timeoutMs)
            : null;

        try {
            var fetchOptions = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify(enriched)
            };
            if (controller) {
                fetchOptions.signal = controller.signal;
            }

            var res = await fetch(cfg.WEBHOOK_URL || '/api/webhook/web-lead', fetchOptions);
            var data = null;
            try {
                data = await res.json();
            } catch (_) {
                data = null;
            }

            if (!res.ok || !data || data.ok !== true || !data.folio) {
                var serverMsg = (data && (data.error || data.message))
                    ? String(data.error || data.message)
                    : ('Error HTTP ' + res.status);
                throw new Error(serverMsg);
            }

            var confirmedSummary = buildLeadSummary(Object.assign({}, enriched, { folio: data.folio }));
            var waUrl = buildWhatsAppUrl(confirmedSummary);

            var leadRecord = {
                folio: data.folio,
                name: enriched.name || '',
                email: enriched.email || '',
                phone: enriched.phone || '',
                source: enriched.source || '',
                schedule_preference: enriched.schedule_preference || '',
                waUrl: waUrl,
                timestamp: new Date().toISOString()
            };

            try {
                if (typeof sessionStorage !== 'undefined') {
                    sessionStorage.setItem('efi_last_wa_url', waUrl);
                    sessionStorage.setItem('efi_last_lead', JSON.stringify(leadRecord));
                }
            } catch (_) {}

            window.dataLayer = window.dataLayer || [];
            window.dataLayer.push({
                event: 'generate_lead',
                event_category: srcPayload.event_category || 'lead_form',
                form_id: srcPayload.form_id || 'lead-form',
                form_name: srcPayload.form_name || srcPayload.source || 'Lead Form',
                event_label: srcPayload.event_label || srcPayload.pain || 'general',
                lead_folio: data.folio,
                lead_source: srcPayload.source || 'Web'
            });

            return {
                ok: true,
                folio: data.folio,
                waUrl: waUrl,
                saved: Boolean(data.saved)
            };
        } catch (err) {
            var errMsg = (err && err.name === 'AbortError')
                ? 'Tiempo de espera agotado al conectar con el servidor.'
                : ((err && err.message) ? err.message : 'Error de conexión al enviar la solicitud.');

            var fallbackSummary = buildLeadSummary(enriched);
            return {
                ok: false,
                error: errMsg,
                waUrl: buildWhatsAppUrl(fallbackSummary),
                mailtoUrl: buildMailtoUrl('Solicitud de diagnóstico - Efinnovation', fallbackSummary)
            };
        } finally {
            if (timerId !== null) {
                clearTimeout(timerId);
            }
        }
    }

    function clearElement(el) {
        if (!el) return;
        while (el.firstChild) {
            el.removeChild(el.firstChild);
        }
    }

    function renderFallbackError(containerEl, result) {
        if (!containerEl) return;

        clearElement(containerEl);
        containerEl.removeAttribute('hidden');
        containerEl.setAttribute('role', 'alert');
        containerEl.classList.add('form-error-box', 'visible');

        var msgP = document.createElement('p');
        var strong = document.createElement('strong');
        strong.textContent = 'No pudimos conectar con el servidor en este momento.';
        msgP.appendChild(strong);
        msgP.appendChild(
            document.createTextNode(' Tu información está lista para enviarse directamente en un clic por WhatsApp o correo electrónico:')
        );
        containerEl.appendChild(msgP);

        var actions = document.createElement('div');
        actions.className = 'form-fallback-actions';

        var waBtn = document.createElement('a');
        waBtn.className = 'btn-whatsapp-outline';
        waBtn.href = (result && result.waUrl) ? result.waUrl : buildWhatsAppUrl('');
        waBtn.target = '_blank';
        waBtn.rel = 'noopener noreferrer';
        var waIcon = document.createElement('i');
        waIcon.className = 'fab fa-whatsapp';
        waIcon.setAttribute('aria-hidden', 'true');
        waBtn.appendChild(waIcon);
        waBtn.appendChild(document.createTextNode(' Enviar por WhatsApp'));

        var mailBtn = document.createElement('a');
        mailBtn.className = 'btn-corp-secondary';
        mailBtn.href = (result && result.mailtoUrl)
            ? result.mailtoUrl
            : buildMailtoUrl('Solicitud de diagnóstico - Efinnovation', '');
        var mailIcon = document.createElement('i');
        mailIcon.className = 'fas fa-envelope';
        mailIcon.setAttribute('aria-hidden', 'true');
        mailBtn.appendChild(mailIcon);
        mailBtn.appendChild(document.createTextNode(' Enviar por Correo'));

        actions.appendChild(waBtn);
        actions.appendChild(mailBtn);
        containerEl.appendChild(actions);
    }

    function readSelectText(selectEl) {
        if (!selectEl) return '';
        var idx = selectEl.selectedIndex;
        if (idx >= 0 && selectEl.options && selectEl.options[idx]) {
            var opt = selectEl.options[idx];
            if (!opt.value && opt.disabled) return '';
            return String(opt.text || opt.value || '').trim();
        }
        return String(selectEl.value || '').trim();
    }

    function bindLandingForm(options) {
        var opts = options || {};
        var form = opts.formId ? document.getElementById(opts.formId) : null;
        if (!form) return;

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            var fallbackEl = opts.fallbackId ? document.getElementById(opts.fallbackId) : null;
            if (fallbackEl) {
                fallbackEl.classList.remove('visible');
                clearElement(fallbackEl);
            }

            var statusEl = form.querySelector('.form-status');
            if (statusEl) {
                statusEl.classList.remove('success', 'error');
                statusEl.textContent = '';
                statusEl.style.display = 'none';
            }

            var submitBtn = form.querySelector('button[type="submit"]');
            var originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerHTML = '<span>Enviando solicitud...</span> <i class="fas fa-spinner fa-spin" aria-hidden="true"></i>';
            }

            var nameInput = form.querySelector('[name="name"]');
            var emailInput = form.querySelector('[name="email"]');
            var phoneInput = form.querySelector('[name="phone"]');
            var companyInput = form.querySelector('[name="company"]');
            var messageInput = form.querySelector('[name="message"]');
            var painSelect = form.querySelector('select[name="pain"]');
            var scheduleSelect = form.querySelector('select[name="schedule_preference"]');
            var hiddenSource = form.querySelector('input[type="hidden"][name="source"]') || form.querySelector('[name="source"]');

            var resolvedSource = (hiddenSource && hiddenSource.value && hiddenSource.value.trim())
                ? hiddenSource.value.trim()
                : (opts.source || 'Landing Page');

            var payload = {
                name: nameInput ? String(nameInput.value || '').trim() : '',
                company: companyInput ? String(companyInput.value || '').trim() : '',
                email: emailInput ? String(emailInput.value || '').trim() : '',
                phone: phoneInput ? String(phoneInput.value || '').trim() : '',
                pain: readSelectText(painSelect),
                schedule_preference: readSelectText(scheduleSelect),
                message: messageInput ? String(messageInput.value || '').trim() : '',
                source: resolvedSource,
                form_id: opts.formId,
                form_name: opts.formName || resolvedSource,
                event_category: 'landing_form'
            };

            var res;
            try {
                res = await submitLead(payload);
            } catch (err) {
                var fallbackSummary = buildLeadSummary(payload);
                res = {
                    ok: false,
                    error: (err && err.message) ? err.message : 'Error de conexión al enviar la solicitud.',
                    waUrl: buildWhatsAppUrl(fallbackSummary),
                    mailtoUrl: buildMailtoUrl('Solicitud de diagnóstico - Efinnovation', fallbackSummary)
                };
            }

            if (res && res.ok) {
                if (statusEl) {
                    statusEl.textContent = '¡Solicitud registrada! Folio ' + res.folio + '. Redirigiendo...';
                    statusEl.classList.remove('error');
                    statusEl.classList.add('success');
                    statusEl.style.display = 'block';
                }
                setTimeout(function () {
                    window.location.href = '/gracias.html';
                }, 400);
                return;
            }

            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = originalBtnHtml;
            }

            renderFallbackError(fallbackEl || statusEl, res);
        });
    }

    function buildBookingUrl(url, leadData) {
        var base = typeof url === 'string' ? url.trim() : '';
        if (!/^https?:\/\//i.test(base)) return '';
        var data = leadData && typeof leadData === 'object' ? leadData : null;
        if (!data || (!data.name && !data.email)) return base;
        try {
            var u = new URL(base);
            if (data.name && !u.searchParams.has('name')) u.searchParams.set('name', String(data.name).trim());
            if (data.email && !u.searchParams.has('email')) u.searchParams.set('email', String(data.email).trim());
            return u.toString();
        } catch (_) {
            return base;
        }
    }

    function hydrateBookingButtons() {
        var cfg = getConfig();
        var bookingUrl = typeof cfg.BOOKING_URL === 'string' ? cfg.BOOKING_URL.trim() : '';
        if (!/^https?:\/\//i.test(bookingUrl)) return;

        var lastLead = null;
        try {
            if (typeof sessionStorage !== 'undefined') {
                var raw = sessionStorage.getItem('efi_last_lead');
                if (raw) lastLead = JSON.parse(raw);
            }
        } catch (_) {}

        var resolvedUrl = buildBookingUrl(bookingUrl, lastLead);
        var ctaElements = document.querySelectorAll('[data-booking-cta]');
        ctaElements.forEach(function (el) {
            el.setAttribute('href', resolvedUrl);
            el.removeAttribute('hidden');
        });
    }

    window.EfiLeadCapture = {
        getUtmParams: getUtmParams,
        buildLeadSummary: buildLeadSummary,
        buildBookingUrl: buildBookingUrl,
        buildWhatsAppUrl: buildWhatsAppUrl,
        buildMailtoUrl: buildMailtoUrl,
        submitLead: submitLead,
        renderFallbackError: renderFallbackError,
        bindLandingForm: bindLandingForm,
        hydrateBookingButtons: hydrateBookingButtons
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hydrateBookingButtons);
    } else {
        hydrateBookingButtons();
    }
})(window, document);
