/* ==========================================================================
   Live Merch Events — Alternative 1 behaviour
   - Single lead submission integration point: sendLead(lead)
   - Gentle inline & modal form validation + thank-you state
   - Accessible quote modal (<dialog>) with #contact fallback
   - Hero portrait video pause/play, reduced-motion, and off-screen pause
   - Scroll-aware header & mobile navigation drawer
   ========================================================================== */

/* ==========================================================================
   FORM SUBMISSION: THE ONE INTEGRATION POINT
   --------------------------------------------------------------------------
   Both the inline consultation form and the "Get a quote" dialog call
   sendLead(lead), which emails the lead to LEAD_EMAIL (the address shown on
   the page) through FormSubmit (formsubmit.co), a form-to-email relay for
   static sites. There is no account: the first submission from a new domain
   sends an "Activate Form" email to LEAD_EMAIL, and nothing is delivered
   until that link is clicked.

   FormSubmit often takes 30+ seconds to answer, and sometimes answers with
   a server error (5xx) even though the email still goes out. So sendLead
   resolves (the visitor sees "Thanks") when FormSubmit confirms, when it is
   still working after LEAD_WAIT_MS (the request carries on), or when it
   answers 5xx. It throws (the visitor sees an error with the email address)
   only on a definite refusal, such as "This form needs Activation" or a 4xx,
   or when the request can't leave the browser at all (offline).

   Lead shape (from readLead):
     { name, company, phone, email, message, source, page, submittedAt }
   ========================================================================== */
const LEAD_EMAIL = "events@livemerchevents.com";
const LEAD_ENDPOINT = "https://formsubmit.co/ajax/" + LEAD_EMAIL;
const LEAD_WAIT_MS = 8000;

async function sendLead(lead) {
  const fields = {
    Name: lead.name,
    Company: lead.company || "Not given",
    Phone: lead.phone || "Not given",
    Email: lead.email || "Not given",
    "Event details": lead.message || "Not given",
    Form: /dialog/.test(lead.source) ? "Get a quote pop-up" : "Contact form",
    Page: lead.page,
    // FormSubmit settings
    _subject: "New event inquiry from " + lead.name + (lead.company ? ", " + lead.company : ""),
    _template: "table",
    _captcha: "false",
  };
  if (lead.email) fields._replyto = lead.email;

  // Never aborted: a slow request keeps going after the visitor sees "Thanks".
  const request = fetch(LEAD_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(fields),
  }).then(async (res) => ({ status: res.status, data: await res.json().catch(() => ({})) }));

  const stillSending = new Promise((resolve) => setTimeout(resolve, LEAD_WAIT_MS, null));
  const answer = await Promise.race([request, stillSending]);

  if (!answer || answer.status >= 500) return;   // slow or server error: it goes out anyway
  // FormSubmit reports success as "true" (a string); accept a boolean too.
  if (String(answer.data.success) !== "true") {
    throw new Error("Lead not delivered (" + answer.status + "): " + (answer.data.message || "no message"));
  }
}
/* ======================= end of integration point ======================= */


/* --------------------------------------------------------------------------
   Gentle Validation: Name is required, plus a phone number or an email
   (at least one). Phone and email formats are checked when typed.
   -------------------------------------------------------------------------- */
const RULES = {
  name(value) {
    return value.trim() ? "" : "Please enter your name so we know who to reply to.";
  },
  email(value) {
    const v = value.trim();
    if (!v) return "";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
      ? ""
      : "Please check the email format (for example, name@company.com).";
  },
  phone(value) {
    const v = value.trim();
    if (!v) return "";
    return v.replace(/\D/g, "").length >= 7
      ? ""
      : "Please enter a valid phone number with at least 7 digits.";
  },
};

function showFieldError(input, message) {
  const errorEl = document.getElementById(input.id + "-error");
  if (message) {
    input.setAttribute("aria-invalid", "true");
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }
  } else {
    input.removeAttribute("aria-invalid");
    if (errorEl) {
      errorEl.textContent = "";
      errorEl.hidden = true;
    }
  }
}

function validateField(input) {
  const rule = RULES[input.name];
  if (!rule) return true;
  const message = rule(input.value);
  showFieldError(input, message);
  return !message;
}

const CONTACT_MISSING = "Please add a phone number or an email so we can get back to you.";

// Phone and email are checked together: each must be well formed if typed,
// and at least one must be filled in. When both are empty, one message shows
// under Email, both fields are flagged, and Phone also points at that message.
// Returns the first invalid field of the pair, or null.
function validateContact(form) {
  const phone = form.elements.phone;
  const email = form.elements.email;
  if (!phone || !email) return null;
  phone.setAttribute("aria-describedby", phone.id + "-error");
  const phoneOk = validateField(phone);
  const emailOk = validateField(email);
  if (!phone.value.trim() && !email.value.trim()) {
    showFieldError(email, CONTACT_MISSING);
    phone.setAttribute("aria-invalid", "true");
    phone.setAttribute("aria-describedby", phone.id + "-error " + email.id + "-error");
    return phone;
  }
  if (!phoneOk) return phone;
  if (!emailOk) return email;
  return null;
}

function validateForm(form) {
  let firstInvalid = null;
  for (const input of form.querySelectorAll("input, textarea")) {
    if (input.name === "phone" || input.name === "email") continue;
    if (!validateField(input) && !firstInvalid) firstInvalid = input;
  }
  // Always check the pair so every problem shows at once. Name comes before
  // phone and email in the form, so it gets focus first.
  const contactInvalid = validateContact(form);
  return firstInvalid || contactInvalid;
}

function readLead(form) {
  const data = new FormData(form);
  const get = (key) => String(data.get(key) || "").trim();
  return {
    name: get("name"),
    company: get("company"),
    phone: get("phone"),
    email: get("email"),
    message: get("message"),
    source: form.dataset.source || "alternative1",
    page: window.location.href,
    submittedAt: new Date().toISOString(),
  };
}

function firstName(fullName) {
  return fullName.split(/\s+/)[0] || "there";
}

function resetLeadForm(host) {
  const form = host.querySelector("[data-lead-form]");
  const success = host.querySelector("[data-lead-success]");
  form.reset();
  form.dataset.attempted = "";
  form.querySelectorAll("input, textarea").forEach((el) => showFieldError(el, ""));
  if (form.elements.phone) form.elements.phone.setAttribute("aria-describedby", form.elements.phone.id + "-error");
  const status = form.querySelector(".lead-form__status");
  status.textContent = "";
  status.classList.remove("is-error");
  form.hidden = false;
  success.hidden = true;
  delete host.dataset.state;
}

function initLeadForm(form) {
  const host = form.closest("[data-form-host]");
  const success = host.querySelector("[data-lead-success]");
  const submit = form.querySelector('[type="submit"]');
  const status = form.querySelector(".lead-form__status");

  form.addEventListener("input", (event) => {
    if (!form.dataset.attempted) return;
    const name = event.target.name;
    if (name === "phone" || name === "email") validateContact(form);
    else if (name in RULES) validateField(event.target);
  });

  form.addEventListener("focusout", (event) => {
    const el = event.target;
    if (!form.dataset.attempted && el.name in RULES && el.name !== "name" && el.value.trim()) {
      validateField(el);
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    form.dataset.attempted = "true";
    status.textContent = "";
    status.classList.remove("is-error");

    const firstInvalid = validateForm(form);
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    const lead = readLead(form);
    submit.disabled = true;
    submit.textContent = "Sending…";

    try {
      await sendLead(lead);
      host.querySelectorAll("[data-lead-first-name]").forEach((el) => {
        el.textContent = firstName(lead.name);
      });
      form.hidden = true;
      success.hidden = false;
      host.dataset.state = "sent";
      success.focus();
    } catch (error) {
      console.error(error);
      const mail = document.createElement("a");
      mail.href = "mailto:" + LEAD_EMAIL;
      mail.textContent = LEAD_EMAIL;
      status.textContent = "Your request didn’t go through. Please try again, or email us at ";
      status.append(mail, ".");
      status.classList.add("is-error");
    } finally {
      submit.disabled = false;
      submit.textContent = submit.dataset.submitLabel || "Send request";
    }
  });

  host.querySelectorAll("[data-lead-reset]").forEach((button) => {
    button.addEventListener("click", () => {
      resetLeadForm(host);
      form.querySelector("input").focus();
    });
  });
}

document.querySelectorAll("[data-lead-form]").forEach(initLeadForm);

/* --------------------------------------------------------------------------
   Quote Dialog
   -------------------------------------------------------------------------- */
const dialog = document.getElementById("quote-dialog");
let lastTrigger = null;

if (dialog && typeof dialog.showModal === "function") {
  const dialogHost = dialog.querySelector("[data-form-host]");

  document.querySelectorAll("[data-open-quote]").forEach((trigger) => {
    trigger.setAttribute("role", "button");
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      lastTrigger = trigger;
      if (!dialogHost.querySelector("[data-lead-success]").hidden) {
        resetLeadForm(dialogHost);
      }
      dialog.showModal();
      const firstInput = dialog.querySelector("input");
      if (firstInput) firstInput.focus();
    });
    trigger.addEventListener("keydown", (event) => {
      if (event.key === " ") {
        event.preventDefault();
        trigger.click();
      }
    });
  });

  dialog.querySelectorAll("[data-dialog-close]").forEach((button) => {
    button.addEventListener("click", () => dialog.close());
  });

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  dialog.addEventListener("close", () => {
    if (lastTrigger) lastTrigger.focus();
  });
}

/* --------------------------------------------------------------------------
   Header scroll state & mobile menu drawer
   -------------------------------------------------------------------------- */
const header = document.querySelector("[data-header]");
if (header) {
  const syncHeader = () => {
    header.classList.toggle("is-scrolled", window.scrollY > 24);
  };
  window.addEventListener("scroll", syncHeader, { passive: true });
  syncHeader();
}

const menuToggle = document.querySelector("[data-menu-toggle]");
const mobileMenu = document.querySelector("[data-mobile-menu]");
if (menuToggle && mobileMenu) {
  const setMenuOpen = (open) => {
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    mobileMenu.hidden = !open;
  };

  menuToggle.addEventListener("click", () => {
    const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
    setMenuOpen(!isOpen);
  });

  mobileMenu.querySelectorAll("[data-menu-link]").forEach((link) => {
    link.addEventListener("click", () => setMenuOpen(false));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !mobileMenu.hidden) {
      setMenuOpen(false);
      menuToggle.focus();
    }
  });
}

/* --------------------------------------------------------------------------
   Background Videos (reduced motion, pause/play, pause off-screen)
   Supports any number of [data-video-region] blocks (hero + mid-page banner).
   -------------------------------------------------------------------------- */
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function initBgVideo(region) {
  const video = region.querySelector("[data-bg-video], [data-hero-video]");
  if (!video) return;

  const toggle = region.querySelector("[data-video-toggle]");
  const toggleLabel = toggle && toggle.querySelector("[data-video-toggle-label]");
  let userPaused = false;
  let inView = true;

  if (reduceMotion.matches) {
    video.removeAttribute("autoplay");
    video.preload = "none";
  }

  const updateToggle = () => {
    if (!toggle) return;
    toggle.hidden = reduceMotion.matches;
    toggle.dataset.state = userPaused ? "paused" : "playing";
    if (toggleLabel) toggleLabel.textContent = userPaused ? "Play video" : "Pause video";
  };

  const sync = () => {
    if (!reduceMotion.matches && !userPaused && inView) {
      const attempt = video.play();
      if (attempt && attempt.catch) {
        attempt.catch((error) => {
          if (error && error.name === "NotAllowedError") {
            userPaused = true;
            updateToggle();
          }
        });
      }
    } else {
      video.pause();
    }
    updateToggle();
  };

  if (toggle) {
    toggle.addEventListener("click", () => {
      userPaused = !userPaused;
      sync();
    });
  }

  if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", sync);

  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      inView = entries[0].isIntersecting;
      sync();
    }).observe(region);
  }

  sync();
}

document.querySelectorAll("[data-video-region]").forEach(initBgVideo);
