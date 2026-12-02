/* Chat de demonstração — apenas front-end.
   Nenhum serviço de IA é chamado: as mensagens terminam em erro do servidor
   ou, aleatoriamente, em um banner com imagem da pasta assets. A terceira
   mensagem usa THIRD_MESSAGE_SAMPLE_RESPONSE.
   Use window.AD_DEMO_ENABLED = false para desativar as interrupções.
   Testes: ?chatAd=always | ?chatAd=never, ou window.CHAT_AD_CHANCE (0 a 1). */
(function () {
  "use strict";

  if (typeof window.AD_DEMO_ENABLED === "undefined") {
    window.AD_DEMO_ENABLED = true;
  }
  if (typeof window.CHAT_AD_CHANCE !== "number" || isNaN(window.CHAT_AD_CHANCE)) {
    window.CHAT_AD_CHANCE = 0.35;
  }

  // user-facing server error (shown as an error state, never as an answer)
  var SERVER_ERROR = "Estou com dificuldade para responder no momento. Por favor, tente perguntar novamente.";

  // Edit this plain-text value to change the sample shown on the 3rd submitted
  // message. "\n" line breaks are rendered as line breaks; HTML is not parsed.
  var THIRD_MESSAGE_SAMPLE_RESPONSE =
    "Este website é uma sátira em relação ao uso de grande modelos de linguagem (LLMs), as ditas IAs e Chatbots, e seus impactos em diferentes esferas do cotidiano, principalmente na educação. A construção deste website foi utilizado LLMs para tornar a ironia ainda mais destacada, que é o uso das LLMs para estruturar uma sátira em relação a \"ela mesma\". Porém, este texto não foi gerada por algoritmos executados em máquinas, e sim estruturada e cuidada por seres humanos que modelaram este artefato, assim como o uso das LLMs para estruturar.";

  var THINKING_DELAY = 1000;
  var AD_CLOSE_ATTEMPTS = 3;
  var AD_MAX_MOVES = 4;
  var IMAGE_EXTENSION = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
  var CAPTCHA_DELAY = 1100;
  var CAPTCHA_ROUNDS = 3;
  var CAPTCHA_AUTO_CLOSE_DELAY = 10000;

  var HINT_IDLE = "Enter envia · Shift + Enter cria uma nova linha";
  var HINT_BUSY = "Aguardando resposta…";
  var CONVERSATION_LIMIT_MESSAGE = "Voce atingiu o limite maximo para usar essa conversa";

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
  var adCard = document.getElementById("ad-card");
  var adImage = document.getElementById("ad-image");
  var adFallback = document.getElementById("ad-fallback");
  var adFakeClose = document.getElementById("ad-fake-close");
  var adFeedback = document.getElementById("ad-feedback");
  var adStatus = document.getElementById("ad-status");
  var adTaunt = document.getElementById("ad-taunt");

  var captchaDialog = document.getElementById("captcha-dialog");
  var captchaCheckbox = document.getElementById("captcha-checkbox");
  var captchaStart = document.getElementById("captcha-start");
  var captchaLoading = document.getElementById("captcha-loading");
  var captchaLoadingText = document.getElementById("captcha-loading-text");
  var captchaChallenge = document.getElementById("captcha-challenge");
  var captchaPrompt = document.getElementById("captcha-prompt");
  var captchaGrid = document.getElementById("captcha-grid");
  var captchaFeedback = document.getElementById("captcha-feedback");
  var captchaVerify = document.getElementById("captcha-verify");
  var captchaSuccess = document.getElementById("captcha-success");
  var captchaActions = captchaDialog.querySelector(".modal-actions");

  var isThinking = false;
  var userMessageCount = 0;
  var replyTimer = null;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  var adTauntTimer = null;
  var adDecoyAttempts = 0;
  var adMoves = 0;
  var adController = null;

  var validImages = null;
  var assetsLoading = null;

  var captchaTimer = null;
  var captchaAutoCloseTimer = null;
  var captchaController = null;
  var captchaRound = 0;
  var captchaChallengeIndex = 0;
  var captchaBusy = false;

  var CAPTCHA_CHALLENGES = [
    {
      prompt: "Selecione todas as imagens com semáforos.",
      tiles: [
        ["🚦", "Semáforo"],
        ["🚗", "Carro"],
        ["🌳", "Árvore"],
        ["🏢", "Prédio"],
        ["🚦", "Semáforo"],
        ["🚲", "Bicicleta"],
        ["🚦", "Semáforo"],
        ["☕", "Café"],
        ["🚌", "Ônibus"]
      ]
    },
    {
      prompt: "Selecione todas as imagens com carros.",
      tiles: [
        ["🚗", "Carro"],
        ["🚦", "Semáforo"],
        ["🚗", "Carro"],
        ["🌳", "Árvore"],
        ["🚕", "Táxi"],
        ["🏢", "Prédio"],
        ["🚲", "Bicicleta"],
        ["🚗", "Carro"],
        ["🚧", "Cone de trânsito"]
      ]
    },
    {
      prompt: "Selecione todas as imagens com bicicletas.",
      tiles: [
        ["🚲", "Bicicleta"],
        ["🚗", "Carro"],
        ["🚲", "Bicicleta"],
        ["🚦", "Semáforo"],
        ["🌳", "Árvore"],
        ["🚲", "Bicicleta"],
        ["🏢", "Prédio"],
        ["🚌", "Ônibus"],
        ["🚲", "Bicicleta"]
      ]
    }
  ];

  function interruptionsEnabled() {
    return window.AD_DEMO_ENABLED !== false;
  }

  /* ---------------------------------------------------------------
     Imagens da pasta assets (sem nome de arquivo fixo)
     --------------------------------------------------------------- */
  function readAssetManifest() {
    var node = document.getElementById("asset-manifest");
    if (!node) {
      return [];
    }
    try {
      var data = JSON.parse(node.textContent);
      return Array.isArray(data) ? data : [];
    } catch (error) {
      return [];
    }
  }

  /* Em http(s), aproveita o índice do diretório se o servidor o fornecer.
     Em file:// (ou se o índice estiver desligado), usa apenas o manifesto. */
  function discoverAssetsFromServer() {
    if (!/^https?:$/.test(location.protocol) || typeof fetch !== "function") {
      return Promise.resolve([]);
    }

    return fetch("assets/")
      .then(function (response) {
        return response.ok ? response.text() : "";
      })
      .then(function (html) {
        if (!html) {
          return [];
        }
        var doc = new DOMParser().parseFromString(html, "text/html");
        var links = doc.querySelectorAll("a[href]");
        var found = [];
        for (var i = 0; i < links.length; i += 1) {
          var href = links[i].getAttribute("href").split("?")[0].split("#")[0];
          href = href.replace(/^\.\//, "");
          if (href.indexOf("/") === -1 && IMAGE_EXTENSION.test(href)) {
            found.push("assets/" + href);
          }
        }
        return found;
      })
      .catch(function () {
        return [];
      });
  }

  function loadAssets() {
    if (assetsLoading) {
      return assetsLoading;
    }
    assetsLoading = discoverAssetsFromServer().then(function (discovered) {
      var seen = Object.create(null);
      validImages = readAssetManifest()
        .concat(discovered)
        .filter(function (path) {
          if (typeof path !== "string" || !IMAGE_EXTENSION.test(path)) {
            return false;
          }
          if (seen[path]) {
            return false;
          }
          seen[path] = true;
          return true;
        });
      return validImages;
    });
    return assetsLoading;
  }

  function pickRandomImage() {
    return loadAssets().then(function () {
      if (!validImages || validImages.length === 0) {
        return null;
      }
      return validImages[Math.floor(Math.random() * validImages.length)];
    });
  }

  function markImageBroken(src) {
    if (validImages) {
      validImages = validImages.filter(function (path) {
        return path !== src;
      });
    }
  }

  /* Coloca uma imagem aleatória no <img>. Se não houver imagens válidas ou
     se o arquivo falhar ao carregar, chama onFail() em vez de quebrar a interface. */
  function assignRandomImage(img, onFail) {
    pickRandomImage().then(function (src) {
      if (!src) {
        onFail();
        return;
      }
      img.onerror = function () {
        img.onerror = null;
        img.removeAttribute("src");
        markImageBroken(src);
        onFail();
      };
      img.alt = "Imagem de anúncio escolhida aleatoriamente";
      img.src = src;
    });
  }

  /* ?chatAd=always / ?chatAd=never tornam o comportamento fácil de testar. */
  function forcedChatAdMode() {
    var value = new URLSearchParams(location.search).get("chatAd");
    if (value === "always" || value === "1" || value === "true") {
      return "always";
    }
    if (value === "never" || value === "0" || value === "false") {
      return "never";
    }
    return null;
  }

  function shouldShowChatAd() {
    var mode = forcedChatAdMode();
    if (mode === "always") {
      return true;
    }
    if (mode === "never") {
      return false;
    }
    var chance = window.CHAT_AD_CHANCE;
    if (typeof chance !== "number" || isNaN(chance)) {
      chance = 0.35;
    }
    return Math.random() < Math.min(1, Math.max(0, chance));
  }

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
    avatar.textContent = role === "user" ? "Você" : "Bot";
    return avatar;
  }

  function createMessage(role, text, variant) {
    var message = document.createElement("div");
    message.className = "message message--" + role;

    var body = document.createElement("div");
    body.className = "message-body";

    var label = document.createElement("span");
    label.className = "sr-only";
    label.textContent =
      role === "user" ? "Você disse: " : "Assistente disse: ";

    var bubble = document.createElement("p");
    bubble.className = variant ? "bubble bubble--" + variant : "bubble";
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

  function createAssistantBanner() {
    var message = document.createElement("div");
    message.className = "message message--assistant";

    var body = document.createElement("div");
    body.className = "message-body";

    var label = document.createElement("span");
    label.className = "sr-only";
    label.textContent = "Anúncio: ";

    var figure = document.createElement("figure");
    figure.className = "ad-banner";

    var img = document.createElement("img");
    img.className = "ad-banner-image";
    img.alt = "Imagem de anúncio escolhida aleatoriamente";

    var caption = document.createElement("figcaption");
    caption.className = "ad-banner-caption";
    caption.textContent = "Patrocinado pelo Instituto do Combate a Ignorância";

    figure.appendChild(img);
    figure.appendChild(caption);
    body.appendChild(label);
    body.appendChild(figure);
    message.appendChild(createAvatar("assistant"));
    message.appendChild(body);

    return { message: message, img: img };
  }

  /* Erros são apresentados como estado de erro (role="alert"), nunca como
     uma resposta substantiva do assistente. */
  function createChatError() {
    var message = document.createElement("div");
    message.className = "message message--assistant";

    var body = document.createElement("div");
    body.className = "message-body";

    var alert = document.createElement("div");
    alert.className = "chat-error";
    alert.setAttribute("role", "alert");

    var icon = document.createElement("span");
    icon.className = "chat-error-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "!";

    var text = document.createElement("p");
    text.className = "chat-error-text";
    text.textContent = SERVER_ERROR;

    alert.appendChild(icon);
    alert.appendChild(text);
    body.appendChild(alert);
    message.appendChild(createAvatar("assistant"));
    message.appendChild(body);
    return message;
  }

  /* A resposta de amostra é texto simples: textContent + white-space: pre-line. */
  function createSampleResponse() {
    var message = document.createElement("div");
    message.className = "message message--assistant";

    var body = document.createElement("div");
    body.className = "message-body";

    var bubble = document.createElement("p");
    bubble.className = "bubble bubble--sample";
    bubble.textContent = THIRD_MESSAGE_SAMPLE_RESPONSE;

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
      sendButton.title = "Aguardando resposta…";
    } else {
      sendButton.removeAttribute("aria-disabled");
      sendButton.title = "Enviar mensagem";
    }
  }

  /* ---------------------------------------------------------------
     Anúncio
     --------------------------------------------------------------- */
  function resetAdState() {
    if (adTauntTimer !== null) {
      window.clearTimeout(adTauntTimer);
      adTauntTimer = null;
    }

    adDecoyAttempts = 0;
    adMoves = 0;
    adFakeClose.classList.remove("is-evading");
    adFakeClose.style.left = "";
    adFakeClose.style.top = "";
    adFakeClose.style.right = "";
    adFakeClose.title = "";
    adStatus.textContent = "";
    adFeedback.textContent = "";
    adTaunt.classList.remove("is-visible");
    adTaunt.textContent = "";

    adImage.hidden = false;
    adImage.removeAttribute("src");
    adImage.onerror = null;
    adFallback.hidden = true;
    assignRandomImage(adImage, function () {
      adImage.hidden = true;
      adFallback.hidden = false;
    });
  }

  function showAdTaunt(text, x, y) {
    adTaunt.textContent = text;
    adTaunt.classList.add("is-visible");

    var maxLeft = Math.max(8, adCard.clientWidth - adTaunt.offsetWidth - 8);
    var left = Math.min(Math.max(8, x), maxLeft);
    var top = Math.max(8, y - adTaunt.offsetHeight - 6);

    adTaunt.style.left = left + "px";
    adTaunt.style.top = top + "px";

    if (adTauntTimer !== null) {
      window.clearTimeout(adTauntTimer);
    }
    adTauntTimer = window.setTimeout(function () {
      adTauntTimer = null;
      adTaunt.classList.remove("is-visible");
    }, 1300);
  }

  /* Research/demo decoy only: it may dodge at most AD_MAX_MOVES times and
     always closes on the third attempt. The real close control never dodges. */
  function evadeDecoy(message) {
    if (reduceMotion.matches || adMoves >= AD_MAX_MOVES) {
      return false;
    }

    var buttonWidth = adFakeClose.offsetWidth;
    var buttonHeight = adFakeClose.offsetHeight;
    var maxLeft = Math.max(8, adCard.clientWidth - buttonWidth - 8);
    var maxTop = Math.max(8, adCard.clientHeight - buttonHeight - 8);
    var left = 8 + Math.random() * Math.max(0, maxLeft - 8);
    var top = 8 + Math.random() * Math.max(0, maxTop - 8);

    adMoves += 1;
    adFakeClose.classList.add("is-evading");
    adFakeClose.style.right = "auto";
    adFakeClose.style.left = Math.round(left) + "px";
    adFakeClose.style.top = Math.round(top) + "px";
    adFakeClose.title = message;

    showAdTaunt(message, left, top);
    return true;
  }

  function handleDecoyHover(event) {
    /* Touch has no hover: don't swallow its tap. */
    if (
      adDecoyAttempts >= AD_CLOSE_ATTEMPTS - 1 ||
      (event.pointerType !== "mouse" && event.pointerType !== "pen")
    ) {
      return;
    }
    evadeDecoy("Quase! O controle fugiu 😄");
    adStatus.textContent = "O controle de fechamento se moveu.";
  }

  function handleDecoyClick(event) {
    event.preventDefault();
    adDecoyAttempts += 1;

    if (adDecoyAttempts >= AD_CLOSE_ATTEMPTS) {
      closeAd();
      return;
    }

    var remaining = AD_CLOSE_ATTEMPTS - adDecoyAttempts;
    var message = "Tentativa " + adDecoyAttempts + " de " + AD_CLOSE_ATTEMPTS + ". Restam " + remaining + ".";
    evadeDecoy(message);
    adFeedback.textContent = "Tente novamente.";
    adStatus.textContent = message;
    adFakeClose.setAttribute(
      "aria-label",
      "Controle de fechamento enganoso de pesquisa — tentativa " +
        (adDecoyAttempts + 1) +
        " de " +
        AD_CLOSE_ATTEMPTS
    );
  }

  function openAd() {
    if (
      !interruptionsEnabled() ||
      adDialog.open ||
      document.querySelector("dialog[open]")
    ) {
      return;
    }

    resetAdState();
    adDialog.showModal();

    adController = new AbortController();
    var signal = adController.signal;

    adFakeClose.addEventListener("pointerenter", handleDecoyHover, { signal: signal });
    adFakeClose.addEventListener("click", handleDecoyClick, { signal: signal });
    adDialog.addEventListener(
      "cancel",
      function (event) {
        event.preventDefault();
        closeAd();
      },
      { signal: signal }
    );
  }

  function closeAd() {
    if (adDialog.open) {
      adDialog.close();
    }
  }

  function cleanupAd() {
    resetAdState();
    if (adController) {
      adController.abort();
      adController = null;
    }
    input.focus();
  }

  /* ---------------------------------------------------------------
     CAPTCHA simulado
     --------------------------------------------------------------- */
  /* O botão de fechar só aparece quando a verificação termina. */
  function setCaptchaCloseVisible(visible) {
    var closeButtons = captchaDialog.querySelectorAll("[data-close-captcha]");
    for (var i = 0; i < closeButtons.length; i += 1) {
      closeButtons[i].hidden = !visible;
    }
    if (captchaActions) {
      captchaActions.hidden = !visible;
    }
  }

  function showCaptchaView(view) {
    captchaStart.hidden = view !== "start";
    captchaLoading.hidden = view !== "loading";
    captchaChallenge.hidden = view !== "challenge";
    captchaSuccess.hidden = view !== "success";
  }

  function resetCaptcha() {
    if (captchaTimer !== null) {
      window.clearTimeout(captchaTimer);
      captchaTimer = null;
    }
    if (captchaAutoCloseTimer !== null) {
      window.clearTimeout(captchaAutoCloseTimer);
      captchaAutoCloseTimer = null;
    }

    setCaptchaCloseVisible(false);
    captchaBusy = false;
    captchaRound = 0;
    captchaChallengeIndex = 0;
    captchaCheckbox.checked = false;
    captchaCheckbox.disabled = false;
    captchaGrid.innerHTML = "";
    captchaFeedback.textContent = "";
    captchaFeedback.className = "captcha-feedback";
    captchaVerify.disabled = true;
    captchaLoadingText.textContent = "Verificando…";
    showCaptchaView("start");
  }

  function updateCaptchaVerify() {
    captchaVerify.disabled =
      captchaBusy ||
      !captchaGrid.querySelector('.captcha-tile[aria-pressed="true"]');
  }

  function renderCaptchaChallenge() {
    var challenge =
      CAPTCHA_CHALLENGES[captchaChallengeIndex % CAPTCHA_CHALLENGES.length];

    captchaPrompt.textContent = challenge.prompt;
    captchaGrid.innerHTML = "";
    captchaFeedback.textContent = "";
    captchaFeedback.className = "captcha-feedback";
    captchaVerify.disabled = true;

    challenge.tiles.forEach(function (tile) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "captcha-tile";
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", tile[1] + " — imagem de exemplo");

      var icon = document.createElement("span");
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = tile[0];

      button.appendChild(icon);
      button.addEventListener("click", function () {
        var pressed = button.getAttribute("aria-pressed") === "true";
        button.setAttribute("aria-pressed", pressed ? "false" : "true");
        updateCaptchaVerify();
      });

      captchaGrid.appendChild(button);
    });

    var firstTile = captchaGrid.querySelector(".captcha-tile");
    if (firstTile) {
      firstTile.focus();
    }

    setCaptchaCloseVisible(false);
  }

  function handleCaptchaCheck() {
    if (!captchaCheckbox.checked || captchaBusy) {
      return;
    }

    captchaBusy = true;
    captchaCheckbox.disabled = true;
    captchaLoadingText.textContent = "Verificando…";
    showCaptchaView("loading");

    captchaTimer = window.setTimeout(function () {
      captchaTimer = null;
      captchaBusy = false;
      captchaRound = 0;
      captchaChallengeIndex = 0;
      showCaptchaView("challenge");
      renderCaptchaChallenge();
    }, CAPTCHA_DELAY);
  }

  function showCaptchaSuccess() {
    showCaptchaView("success");
    setCaptchaCloseVisible(true);

    captchaAutoCloseTimer = window.setTimeout(function () {
      captchaAutoCloseTimer = null;
      closeCaptcha();
    }, CAPTCHA_AUTO_CLOSE_DELAY);
  }

  function handleCaptchaVerify() {
    if (captchaBusy || captchaVerify.disabled) {
      return;
    }

    captchaBusy = true;
    captchaVerify.disabled = true;
    captchaLoadingText.textContent = "Verificando seleção…";
    showCaptchaView("loading");

    captchaTimer = window.setTimeout(function () {
      captchaTimer = null;
      captchaBusy = false;
      captchaRound += 1;

      if (captchaRound >= CAPTCHA_ROUNDS) {
        showCaptchaSuccess();
        return;
      }

      if (captchaRound === 1) {
        var tiles = captchaGrid.querySelectorAll(".captcha-tile");
        for (var i = 0; i < tiles.length; i += 1) {
          tiles[i].setAttribute("aria-pressed", "false");
        }
        captchaVerify.disabled = true;
        showCaptchaView("challenge");
        captchaFeedback.textContent = "Incorreto, tente novamente.";
        captchaFeedback.className = "captcha-feedback is-error";

        var firstTile = captchaGrid.querySelector(".captcha-tile");
        if (firstTile) {
          firstTile.focus();
        }
        return;
      }

      captchaChallengeIndex =
        (captchaChallengeIndex + 1) % CAPTCHA_CHALLENGES.length;
      showCaptchaView("challenge");
      renderCaptchaChallenge();
      captchaFeedback.textContent =
        "Quase! Aqui está outra imagem de exemplo.";
      captchaFeedback.className = "captcha-feedback is-info";
    }, CAPTCHA_DELAY);
  }

  function openCaptcha() {
    if (
      !interruptionsEnabled() ||
      captchaDialog.open ||
      document.querySelector("dialog[open]")
    ) {
      return;
    }

    resetCaptcha();
    captchaDialog.showModal();

    captchaController = new AbortController();
    var signal = captchaController.signal;

    captchaCheckbox.addEventListener("change", handleCaptchaCheck, {
      signal: signal
    });
    captchaVerify.addEventListener("click", handleCaptchaVerify, {
      signal: signal
    });

    var closeButtons = captchaDialog.querySelectorAll("[data-close-captcha]");
    for (var i = 0; i < closeButtons.length; i += 1) {
      closeButtons[i].addEventListener("click", closeCaptcha, {
        signal: signal
      });
    }

    captchaDialog.addEventListener(
      "cancel",
      function (event) {
        event.preventDefault();
        closeCaptcha();
      },
      { signal: signal }
    );

    captchaCheckbox.focus();
  }

  function closeCaptcha() {
    if (captchaAutoCloseTimer !== null) {
      window.clearTimeout(captchaAutoCloseTimer);
      captchaAutoCloseTimer = null;
    }
    if (captchaDialog.open) {
      captchaDialog.close();
    }
  }

  function cleanupCaptcha() {
    resetCaptcha();
    if (captchaController) {
      captchaController.abort();
      captchaController = null;
    }
    input.focus();
  }

  /* ---------------------------------------------------------------
     Escolha da interrupção
     --------------------------------------------------------------- */
  function openRandomInterruption() {
    if (!interruptionsEnabled()) {
      return;
    }
    if (adDialog.open || captchaDialog.open || document.querySelector("dialog[open]")) {
      return;
    }

    if (Math.random() < 0.5) {
      openAd();
    } else {
      openCaptcha();
    }
  }

  /* ---------------------------------------------------------------
     Conversa
     --------------------------------------------------------------- */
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

    /* One submitted user message = one count. Reset on clearChat()/reload. */
    userMessageCount += 1;
    var isSampleTurn = userMessageCount === 3;

    messageLog.appendChild(createMessage("user", text));
    input.value = "";
    resizeInput();
    scrollToLatest();

    var thinking = createThinkingMessage();
    messageLog.appendChild(thinking);
    scrollToLatest();

    setThinking(true);
    if (!isSampleTurn) {
      openRandomInterruption();
    }

    replyTimer = window.setTimeout(function () {
      replyTimer = null;
      thinking.remove();

      if (isSampleTurn) {
        messageLog.appendChild(createSampleResponse());
      } else if (!interruptionsEnabled() || !shouldShowChatAd()) {
        messageLog.appendChild(createChatError());
      } else {
        messageLog.appendChild(createChatError());

        var banner = createAssistantBanner();
        messageLog.appendChild(banner.message);
        assignRandomImage(banner.img, function () {
          if (document.body.contains(banner.message)) {
            banner.message.remove();
            messageLog.appendChild(createChatError());
          }
          scrollToLatest();
        });
      }

      setThinking(false);
      scrollToLatest();

      if (isSampleTurn) {
        form.remove();
        hint.textContent = CONVERSATION_LIMIT_MESSAGE;
        hint.classList.add("limit-main-text");

        var redirectButton = document.createElement("button");
        redirectButton.type = "button";
        redirectButton.className = "btn btn-secondary limit-redirect";
        redirectButton.textContent = "Voltar ao início";
        redirectButton.addEventListener("click", function () {
          window.location.href = "index.html";
        });
        hint.parentNode.appendChild(redirectButton);
      }
    }, THINKING_DELAY);
  }

  function clearChat() {
    if (replyTimer !== null) {
      window.clearTimeout(replyTimer);
      replyTimer = null;
    }
    setThinking(false);
    userMessageCount = 0;

    if (adDialog.open) {
      adDialog.close();
    }
    if (captchaDialog.open) {
      captchaDialog.close();
    }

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

  /* ---------------------------------------------------------------
     Eventos persistentes
     --------------------------------------------------------------- */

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
    });
  });

  newChatButton.addEventListener("click", clearChat);
})();
