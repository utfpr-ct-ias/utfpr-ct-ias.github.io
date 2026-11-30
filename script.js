/* Chat de demonstração — apenas front-end.
   As respostas são fixas; nenhum serviço de IA é chamado.
   O anúncio e o CAPTCHA são simulações de interface. */
(function () {
  "use strict";

  var DEMO_REPLY =
    "Esta é uma resposta de exemplo do chat de demonstração. Conecte um serviço de IA para gerar respostas reais.";
  var THINKING_DELAY = 1000;
  var AD_CHANCE = 0.5;

  var HINT_IDLE = "Enter envia · Shift + Enter cria uma nova linha";
  var HINT_BUSY = "Aguardando a resposta de demonstração…";

  var conversation = document.getElementById("conversation");
  var messageLog = document.getElementById("message-log");
  var emptyState = document.getElementById("empty-state");
  var form = document.getElementById("composer");
  var input = document.getElementById("message-input");
  var sendButton = document.getElementById("send-button");
  var newChatButton = document.getElementById("new-chat");
  var hint = document.getElementById("input-hint");
  var suggestions = document.querySelectorAll("[data-prompt]");

  var adDialog = document.getElementById("ad-dialog");
  var captchaDialog = document.getElementById("captcha-dialog");
  var captchaButton = document.getElementById("captcha-button");
  var captchaForm = document.getElementById("captcha-form");
  var captchaCheckbox = document.getElementById("captcha-checkbox");
  var captchaSubmit = document.getElementById("captcha-submit");
  var captchaStatus = document.getElementById("captcha-status");

  var isThinking = false;
  var replyTimer = null;
  var captchaCompleted = false;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function scrollToLatest() {
    conversation.scrollTo({
      top: conversation.scrollHeight,
      behavior: reduceMotion.matches ? "auto" : "smooth"
    });
  }

  function resizeInput() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  }

  function createAvatar(role) {
    var avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = role === "user" ? "Você" : "Demo";
    return avatar;
  }

  function createMessage(role, text) {
    var message = document.createElement("div");
    message.className = "message message--" + role;

    var body = document.createElement("div");
    body.className = "message-body";

    var label = document.createElement("span");
    label.className = "sr-only";
    label.textContent =
      role === "user" ? "Você disse: " : "Assistente de demonstração disse: ";

    var bubble = document.createElement("p");
    bubble.className = "bubble";
    bubble.textContent = text;

    body.appendChild(label);
    body.appendChild(bubble);
    message.appendChild(createAvatar(role));
    message.appendChild(body);
    return message;
  }

  function createThinkingMessage() {
    var message = document.createElement("div");
    message.className = "message message--assistant";

    var body = document.createElement("div");
    body.className = "message-body";

    var bubble = document.createElement("div");
    bubble.className = "bubble bubble--thinking";

    var label = document.createElement("span");
    label.className = "thinking-label";
    label.textContent = "Pensando";

    var dots = document.createElement("span");
    dots.className = "thinking-dots";
    dots.setAttribute("aria-hidden", "true");
    dots.appendChild(document.createElement("span"));
    dots.appendChild(document.createElement("span"));
    dots.appendChild(document.createElement("span"));

    bubble.appendChild(label);
    bubble.appendChild(dots);
    body.appendChild(bubble);
    message.appendChild(createAvatar("assistant"));
    message.appendChild(body);
    return message;
  }

  function setThinking(state) {
    isThinking = state;
    hint.textContent = state ? HINT_BUSY : HINT_IDLE;

    if (state) {
      sendButton.setAttribute("aria-disabled", "true");
      sendButton.title = "Aguardando a resposta de demonstração…";
    } else {
      sendButton.removeAttribute("aria-disabled");
      sendButton.title = "Enviar mensagem";
    }
  }

  function maybeShowAd() {
    if (Math.random() >= AD_CHANCE) {
      return;
    }
    if (adDialog.open || document.querySelector("dialog[open]")) {
      return;
    }
    adDialog.showModal();
  }

  function isPointInside(dialog, event) {
    var rect = dialog.getBoundingClientRect();
    return (
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
  }

  function sendMessage() {
    if (isThinking) {
      return;
    }

    var text = input.value.trim();
    if (!text) {
      input.focus();
      return;
    }

    emptyState.hidden = true;

    messageLog.appendChild(createMessage("user", text));
    input.value = "";
    resizeInput();
    scrollToLatest();

    var thinking = createThinkingMessage();
    messageLog.appendChild(thinking);
    scrollToLatest();

    setThinking(true);

    replyTimer = window.setTimeout(function () {
      replyTimer = null;
      thinking.remove();
      messageLog.appendChild(createMessage("assistant", DEMO_REPLY));
      setThinking(false);
      scrollToLatest();
      maybeShowAd();
    }, THINKING_DELAY);
  }

  function clearChat() {
    if (replyTimer !== null) {
      window.clearTimeout(replyTimer);
      replyTimer = null;
    }
    setThinking(false);

    var messages = messageLog.querySelectorAll(".message");
    for (var i = 0; i < messages.length; i += 1) {
      messages[i].remove();
    }

    emptyState.hidden = false;
    input.value = "";
    resizeInput();
    input.focus();
    conversation.scrollTo({ top: 0, behavior: "auto" });
  }

  function resetCaptcha() {
    captchaCompleted = false;
    captchaForm.reset();
    captchaCheckbox.disabled = false;
    captchaSubmit.disabled = true;
    captchaSubmit.textContent = "Concluir verificação";
    captchaStatus.textContent = "";
  }

  /* Anúncio de demonstração */
  document.querySelectorAll("[data-close-ad]").forEach(function (button) {
    button.addEventListener("click", function () {
      adDialog.close();
    });
  });

  adDialog.addEventListener("click", function (event) {
    if (event.target === adDialog && !isPointInside(adDialog, event)) {
      adDialog.close();
    }
  });

  /* CAPTCHA simulado — aberto somente pelo botão */
  captchaButton.addEventListener("click", function () {
    if (captchaDialog.open) {
      return;
    }
    resetCaptcha();
    captchaDialog.showModal();
    captchaCheckbox.focus();
  });

  captchaCheckbox.addEventListener("change", function () {
    captchaSubmit.disabled = !captchaCheckbox.checked || captchaCompleted;
  });

  captchaForm.addEventListener("submit", function (event) {
    event.preventDefault();
    if (!captchaCheckbox.checked || captchaCompleted) {
      return;
    }

    captchaCompleted = true;
    captchaCheckbox.disabled = true;
    captchaSubmit.textContent = "Concluído";
    captchaSubmit.disabled = true;
    captchaStatus.textContent =
      "Verificação simulada concluída. Nenhum dado foi coletado ou enviado.";

    var closeButton = captchaDialog.querySelector(".modal-close");
    if (closeButton) {
      closeButton.focus();
    }
  });

  document.querySelectorAll("[data-close-captcha]").forEach(function (button) {
    button.addEventListener("click", function () {
      captchaDialog.close();
    });
  });

  captchaDialog.addEventListener("close", resetCaptcha);

  captchaDialog.addEventListener("click", function (event) {
    if (event.target === captchaDialog && !isPointInside(captchaDialog, event)) {
      captchaDialog.close();
    }
  });

  /* Conversa */
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    sendMessage();
  });

  input.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) {
      return;
    }
    event.preventDefault();
    sendMessage();
  });

  input.addEventListener("input", resizeInput);

  suggestions.forEach(function (button) {
    button.addEventListener("click", function () {
      if (isThinking) {
        return;
      }
      input.value = button.dataset.prompt || "";
      resizeInput();
      sendMessage();
      input.focus();
    });
  });

  newChatButton.addEventListener("click", clearChat);
})();
