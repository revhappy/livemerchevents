/* ==========================================================================
   Live Merch Events — homepage behaviour
   - Lead forms (inline + quote dialog): validation, submit, success state
   - Quote dialog open/close
   - Mobile menu
   ========================================================================== */

/* ==========================================================================
   FORM SUBMISSION: THE ONE INTEGRATION POINT
   --------------------------------------------------------------------------
   Both forms (the inline consultation form and the "Get a quote" dialog)
   call sendLead() and nothing else. To go live, replace the body of this
   function with a call to the chosen form service or webhook (the site is hosted on GitHub Pages, not GoHighLevel), e.g.:

     const res = await fetch("YOUR_FORM_ENDPOINT_URL", {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify(lead),
     });
     if (!res.ok) throw new Error("Request failed: " + res.status);

   `lead` looks like:
     { name, company, phone, email, message, source, page, submittedAt }
   `source` is "homepage-inline" or "quote-dialog".

   Throwing an error shows the "didn't go through" message and keeps
   what the person typed. Resolving shows the thank-you state.

   RIGHT NOW THIS SENDS NOTHING ANYWHERE. It waits briefly so the
   "Sending…" state is visible, then resolves.
   ========================================================================== */
async function sendLead(lead) {
  void lead; // not sent anywhere yet
  await new Promise((resolve) => setTimeout(resolve, 600));
}
/* ======================= end of integration point ======================= */


/* --------------------------------------------------------------------------
   Validation: gentle. Only Name is required. Email and phone are checked
   only when something has been typed in them.
   -------------------------------------------------------------------------- */
const RULES = {
  name(value) {
    return value.trim() ? "" : "Enter your name so we know who to reply to.";
  },
  email(value) {
    const v = value.trim();
    if (!v) return "";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
      ? ""
      : "Check the email address. It should look like name@company.com.";
  },
  phone(value) {
    const v = value.trim();
    if (!v) return "";
    return v.replace(/\D/g, "").length >= 7
      ? ""
      : "Check the phone number. It should have at least 7 digits.";
  },
};

function showFieldError(input, message) {
  const errorEl = document.getElementById(input.id + "-error");
  if (message) {
    input.setAttribute("aria-invalid", "true");
    if (errorEl) { errorEl.textContent = message; errorEl.hidden = false; }
  } else {
    input.removeAttribute("aria-invalid");
    if (errorEl) { errorEl.textContent = ""; errorEl.hidden = true; }
  }
}

function validateField(input) {
  const rule = RULES[input.name];
  if (!rule) return true;
  const message = rule(input.value);
  showFieldError(input, message);
  return !message;
}

function validateForm(form) {
  let firstInvalid = null;
  for (const input of form.querySelectorAll("input, textarea")) {
    if (!validateField(input) && !firstInvalid) firstInvalid = input;
  }
  return firstInvalid;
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
    source: form.dataset.source || "unknown",
    page: window.location.href,
    submittedAt: new Date().toISOString(),
  };
}

function firstName(fullName) {
  return fullName.split(/\s+/)[0] || "there";
}

/* --------------------------------------------------------------------------
   Lead form controller (shared by both forms)
   -------------------------------------------------------------------------- */
function resetLeadForm(host) {
  const form = host.querySelector("[data-lead-form]");
  const success = host.querySelector("[data-lead-success]");
  form.reset();
  form.dataset.attempted = "";
  form.querySelectorAll("input, textarea").forEach((el) => showFieldError(el, ""));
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

  // After the first submit attempt, re-check fields as the person types,
  // so errors clear as soon as they're fixed.
  form.addEventListener("input", (event) => {
    if (form.dataset.attempted && event.target.name in RULES) {
      validateField(event.target);
    }
  });

  // Before any attempt, check a field when the person leaves it, but only
  // if they typed something (never nag about an empty optional field).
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
      status.textContent = "Your request didn’t go through. Check your connection and try again.";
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
   Quote dialog
   Links marked [data-open-quote] point at #contact, so they still work
   without JavaScript or without <dialog> support.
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
      closeMobileNav();
      // Start fresh if the last visit ended in the thank-you state.
      if (!dialogHost.querySelector("[data-lead-success]").hidden) resetLeadForm(dialogHost);
      dialog.showModal();
      dialog.querySelector("input").focus();
    });
    // role="button" links should also respond to the space bar.
    trigger.addEventListener("keydown", (event) => {
      if (event.key === " ") { event.preventDefault(); trigger.click(); }
    });
  });

  dialog.querySelectorAll("[data-dialog-close]").forEach((button) => {
    button.addEventListener("click", () => dialog.close());
  });

  // Click on the dimmed backdrop closes the dialog.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  dialog.addEventListener("close", () => {
    if (lastTrigger) lastTrigger.focus();
  });
}

/* --------------------------------------------------------------------------
   Mobile menu
   -------------------------------------------------------------------------- */
const navToggle = document.querySelector("[data-nav-toggle]");
const nav = document.getElementById("site-nav");

function closeMobileNav() {
  if (!navToggle || !nav) return;
  navToggle.setAttribute("aria-expanded", "false");
  nav.classList.remove("is-open");
}

if (navToggle && nav) {
  navToggle.addEventListener("click", () => {
    const open = navToggle.getAttribute("aria-expanded") === "true";
    navToggle.setAttribute("aria-expanded", String(!open));
    nav.classList.toggle("is-open", !open);
  });
  nav.addEventListener("click", (event) => {
    if (event.target.closest("a")) closeMobileNav();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && nav.classList.contains("is-open")) {
      closeMobileNav();
      navToggle.focus();
    }
  });
}

/* --------------------------------------------------------------------------
   Hero background video
   - The HTML has autoplay/muted/loop/playsinline, so it plays without JS.
   - prefers-reduced-motion: CSS hides the video and shows the still under it;
     here it is also kept paused so it doesn't decode in the background.
   - Pause/play button for anyone who wants the motion to stop.
   - Pauses while the hero is scrolled out of view.
   -------------------------------------------------------------------------- */
const heroVideo = document.querySelector("[data-hero-video]");
const heroToggle = document.querySelector("[data-video-toggle]");

if (heroVideo) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let userPaused = false;
  let inView = true;

  if (reduceMotion.matches) {
    heroVideo.removeAttribute("autoplay");
    heroVideo.preload = "none";
  }

  const updateToggle = () => {
    if (!heroToggle) return;
    heroToggle.hidden = reduceMotion.matches;
    heroToggle.dataset.state = userPaused ? "paused" : "playing";
    heroToggle.setAttribute("aria-label", userPaused ? "Play background video" : "Pause background video");
  };

  const sync = () => {
    if (!reduceMotion.matches && !userPaused && inView) {
      const attempt = heroVideo.play();
      // Autoplay can be refused (e.g. iOS Low Power Mode). The still stays
      // visible and the button offers to play instead.
      if (attempt && attempt.catch) {
        attempt.catch((error) => {
          if (error && error.name === "NotAllowedError") { userPaused = true; updateToggle(); }
        });
      }
    } else {
      heroVideo.pause();
    }
    updateToggle();
  };

  if (heroToggle) {
    heroToggle.addEventListener("click", () => {
      userPaused = !userPaused;
      sync();
    });
  }

  if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", sync);

  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      inView = entries[0].isIntersecting;
      sync();
    }).observe(heroVideo.closest(".hero") || heroVideo);
  }

  sync();
}

/* --------------------------------------------------------------------------
   Header rule appears once the page scrolls
   -------------------------------------------------------------------------- */
const header = document.querySelector("[data-header]");
if (header) {
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}
