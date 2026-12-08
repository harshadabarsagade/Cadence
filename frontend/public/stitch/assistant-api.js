(function () {
  var status = document.getElementById('assistant-api-status');
  var form = document.getElementById('assistant-command-form');
  var input = document.getElementById('assistant-command-input');
  var history = document.getElementById('assistant-history');

  async function request(url, options) {
    var response = await fetch(url, Object.assign({
      credentials: 'same-origin'
    }, options || {}));
    if (!response.ok) {
      var message = 'Request failed: ' + response.status;
      try {
        var error = await response.json();
        if (error.detail) message = error.detail;
      } catch (error) {
        console.error('Could not read the assistant API error response.', error);
      }
      throw new Error(message);
    }
    return response.status === 204 ? null : response.json();
  }

  function showError(message) {
    status.textContent = message;
    status.hidden = false;
  }

  function addMessage(role, text) {
    var isUser = role === 'user';
    var wrapper = document.createElement('div');
    wrapper.className = isUser
      ? 'self-end max-w-[80%] rounded-lg rounded-br-sm bg-primary text-on-primary px-lg py-md'
      : 'self-start w-full rounded-lg rounded-bl-sm bg-surface-container-low border border-outline-variant p-lg flex flex-col gap-sm';
    var message = document.createElement('p');
    message.className = isUser ? 'font-body text-body-md' : 'font-body text-body-md text-on-surface';
    message.textContent = text;
    wrapper.appendChild(message);
    history.appendChild(wrapper);
    history.scrollTop = history.scrollHeight;
  }

  async function sendCommand(command) {
    var text = command.trim();
    if (!text) return;
    status.hidden = true;
    addMessage('user', text);
    input.value = '';
    try {
      var result = await request('/api/v1/ai/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: text, lang: 'en-US' })
      });
      var reply = result.reply_text;
      var changedTasks = result.created_tasks.length + result.updated_tasks.length;
      if (changedTasks) {
        reply += ' Updated ' + changedTasks + ' task' + (changedTasks === 1 ? '' : 's') + '.';
      }
      addMessage('assistant', reply + ' (' + result.source + ')');
    } catch (error) {
      showError(error.message || 'Could not send your request to Cadence.');
    }
  }

  request('/api/v1/users/me')
    .then(function (user) {
      var name = (user.full_name || '').trim().split(/\s+/)[0];
      document.getElementById('assistant-greeting').textContent =
        name ? 'Ready when you are, ' + name + '.' : 'Ready when you are.';
    })
    .catch(function (error) {
      showError(error.message || 'Could not load your guest profile.');
    });

  history.replaceChildren();
  var empty = document.createElement('p');
  empty.className = 'font-body text-body-sm text-on-surface-variant';
  empty.textContent = 'Your assistant activity will appear here.';
  history.appendChild(empty);

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    void sendCommand(input.value);
  });

  document.querySelectorAll('[data-assistant-command]').forEach(function (button) {
    button.addEventListener('click', function () {
      void sendCommand(button.getAttribute('data-assistant-command') || '');
    });
  });

  var voiceButton = document.getElementById('assistant-voice-input');
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    voiceButton.disabled = true;
    voiceButton.title = 'Voice input is not supported in this browser';
  } else {
    voiceButton.addEventListener('click', function () {
      var recognition = new Recognition();
      recognition.lang = 'en-US';
      recognition.onresult = function (event) {
        var transcript = event.results[0][0].transcript;
        input.value = transcript;
        void sendCommand(transcript);
      };
      recognition.onerror = function (event) {
        showError('Voice input failed: ' + event.error);
      };
      recognition.start();
    });
  }
})();
