(function () {
  var status = document.getElementById('insights-api-status');
  var main = document.querySelector('main');
  var days = 7;
  var taskRows = [];
  var timerRows = [];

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
        console.error('Could not read the insights API error response.', error);
      }
      throw new Error(message);
    }
    return response.status === 204 ? null : response.json();
  }

  function showError(message) {
    status.textContent = message;
    status.hidden = false;
  }

  function dayKey(value) {
    return new Date(value).toISOString().slice(0, 10);
  }

  function renderMetrics(overview, trend) {
    var cards = main.querySelectorAll('section[aria-label="Key productivity metrics"] article');
    var now = Date.now();
    var selectedSessions = timerRows.filter(function (session) {
      var createdAt = new Date(session.created_at).getTime();
      return createdAt <= now && now - createdAt <= days * 86400000;
    });
    var focusSeconds = selectedSessions.reduce(function (sum, session) {
      return sum + session.elapsed_seconds;
    }, 0);
    if (cards[0]) {
      cards[0].querySelectorAll('span')[1].textContent = (focusSeconds / 3600).toFixed(1) + ' hrs';
      cards[0].querySelectorAll('span')[2].textContent = 'Logged focus sessions';
    }
    if (cards[1]) {
      cards[1].querySelectorAll('span')[1].textContent = 'Not tracked';
      cards[1].querySelectorAll('span')[2].textContent = 'Habit tracking is not available yet';
    }
    if (cards[2]) {
      var total = overview.total_tasks;
      var completed = overview.completed_tasks;
      cards[2].querySelectorAll('span')[1].textContent = total
        ? Math.round((completed / total) * 100) + '%'
        : '0%';
      var completedInRange = trend.points.reduce(function (sum, point) {
        return sum + point.completed;
      }, 0);
      cards[2].querySelectorAll('span')[2].textContent =
        completedInRange + ' completed this period · ' + completed + ' of ' + total + ' all-time';
    }
    if (cards[3]) {
      var focusTargets = selectedSessions.reduce(function (sum, session) {
        return sum + session.target_seconds;
      }, 0);
      var focusCompletion = focusTargets
        ? Math.round((focusSeconds / focusTargets) * 100)
        : 0;
      cards[3].querySelectorAll('span')[1].textContent = focusTargets
        ? Math.min(100, focusCompletion) + '%'
        : 'No data yet';
      cards[3].querySelectorAll('span')[2].textContent = focusTargets
        ? 'Completed focus-session time'
        : 'Complete focus sessions to see a ratio';
    }

    var greeting = document.getElementById('insights-greeting');
    request('/api/v1/users/me').then(function (user) {
      var name = (user.full_name || '').trim().split(/\s+/)[0];
      var hour = new Date().getHours();
      var timeGreeting = hour < 12 ? 'Good morning' : (hour < 17 ? 'Good afternoon' : 'Good evening');
      var topGreeting = document.getElementById('insights-top-greeting');
      var avatar = document.querySelector('main header [role="img"]');
      if (avatar) {
        avatar.textContent = name ? name.charAt(0).toUpperCase() : 'G';
        avatar.setAttribute('aria-label', name || 'Guest');
      }
      if (topGreeting) topGreeting.textContent = timeGreeting + (name ? ', ' + name : '');
      if (greeting) greeting.textContent = name
        ? 'Ready when you are, ' + name + '.'
        : 'Ready when you are.';
    }).catch(function (error) {
      showError(error.message || 'Could not load your guest profile.');
    });
  }

  function renderFocusChart() {
    var sections = main.querySelectorAll(':scope > section');
    var focusSection = sections[1];
    if (!focusSection) return;
    var chartCaption = focusSection.querySelector('article:first-child header p');
    if (chartCaption) {
      chartCaption.textContent = days === 7
        ? 'Daily focus time logged across the week'
        : 'Focus time grouped across the selected period';
    }
    var bars = focusSection.querySelectorAll('article:first-child .grid > div');
    var firstDay = new Date();
    firstDay.setUTCHours(0, 0, 0, 0);
    firstDay.setUTCDate(firstDay.getUTCDate() - (days - 1));
    var bucketSize = days / Math.max(1, bars.length);
    var totals = Array.from(bars).map(function () { return 0; });
    timerRows.forEach(function (session) {
      var sessionDate = new Date(dayKey(session.created_at) + 'T00:00:00Z');
      var difference = Math.floor((sessionDate.getTime() - firstDay.getTime()) / 86400000);
      if (difference < 0 || difference >= days) return;
      var index = Math.min(totals.length - 1, Math.floor(difference / bucketSize));
      totals[index] += session.elapsed_seconds;
    });
    var maxHours = Math.max(1, ...totals.map(function (seconds) { return seconds / 3600; }));
    bars.forEach(function (bar, index) {
      var hours = totals[index] / 3600;
      var value = bar.querySelector('span');
      var barShape = bar.querySelector('div');
      var label = bar.querySelectorAll('span')[1];
      if (value) value.textContent = hours.toFixed(1) + 'h';
      if (barShape) barShape.style.height = Math.max(0, Math.round((hours / maxHours) * 92)) + '%';
      if (label) {
        var date = new Date(firstDay);
        date.setUTCDate(firstDay.getUTCDate() + Math.min(days - 1, Math.floor((index + 0.5) * bucketSize)));
        label.textContent = days === 7
          ? date.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' })
          : date.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
      }
    });
    var average = focusSection.querySelector('article:first-child header > span');
    if (average) {
      average.textContent = 'Avg ' + (totals.reduce(function (sum, value) { return sum + value; }, 0) / 3600 / days).toFixed(1) + 'h / day';
    }
  }

  function renderPriorityRates() {
    var sections = main.querySelectorAll(':scope > section');
    var prioritySection = sections[2];
    if (!prioritySection) return;
    var cards = prioritySection.querySelectorAll(':scope > div > div');
    var updatedLabel = prioritySection.querySelector('header > span');
    if (updatedLabel) updatedLabel.textContent = 'Based on saved tasks';
    ['high', 'medium', 'low'].forEach(function (priority, index) {
      var matching = taskRows.filter(function (task) {
        return task.priority === priority || (priority === 'high' && task.priority === 'urgent');
      });
      var complete = matching.filter(function (task) { return task.status === 'done'; }).length;
      var percent = matching.length ? Math.round((complete / matching.length) * 100) : 0;
      var card = cards[index];
      if (!card) return;
      var value = card.querySelector('.font-headline');
      var bar = card.querySelector('.h-2 > div');
      if (value) value.textContent = percent + '%';
      if (bar) bar.style.width = percent + '%';
    });

    var habitList = sections[1] && sections[1].querySelector('article:nth-child(2) ul');
    if (habitList) {
      var consistency = sections[1].querySelector('article:nth-child(2) header > span');
      if (consistency) consistency.textContent = 'No habit data';
      habitList.replaceChildren();
      var item = document.createElement('li');
      item.className = 'font-body text-body-sm text-on-surface-variant';
      item.textContent = 'Habit tracking is not available yet.';
      habitList.appendChild(item);
    }
  }

  async function loadInsights() {
    status.hidden = true;
    try {
      var responses = await Promise.all([
        request('/api/v1/analytics/overview'),
        request('/api/v1/analytics/trend?days=' + days),
        request('/api/v1/tasks/?page=1&page_size=100'),
        request('/api/v1/timer/sessions?limit=200')
      ]);
      var overview = responses[0];
      var trend = responses[1];
      taskRows = responses[2].data;
      timerRows = responses[3];
      renderMetrics(overview, trend);
      renderFocusChart();
      renderPriorityRates();
    } catch (error) {
      taskRows = [];
      timerRows = [];
      renderMetrics({
        total_tasks: 0,
        completed_tasks: 0
      }, { points: [] });
      renderFocusChart();
      renderPriorityRates();
      showError(error.message || 'Could not load your insights.');
    }
  }

  var rangeButtons = main.querySelectorAll('header > div:last-child button');
  rangeButtons.forEach(function (button, index) {
    var range = [7, 30, 90][index];
    button.dataset.rangeDays = String(range);
    button.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');
    button.addEventListener('click', function () {
      days = range;
      rangeButtons.forEach(function (candidate) {
        var active = candidate === button;
        candidate.setAttribute('aria-pressed', String(active));
        candidate.className = active
          ? 'px-lg py-sm rounded-full bg-primary text-on-primary font-label text-label-md'
          : 'px-lg py-sm rounded-full text-on-surface-variant hover:bg-surface-container-low font-label text-label-md';
      });
      void loadInsights();
    });
  });

  var assistantSummary = document.querySelector('#assistant-panel .rounded-lg p');
  var assistantForm = document.querySelector('#assistant-panel form');
  if (assistantSummary) assistantSummary.textContent = 'Generate a summary to see insights from your saved tasks.';
  if (assistantForm) {
    assistantForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var prompt = (assistantForm.querySelector('input').value || '').trim().toLowerCase();
      var period = /\b(today|daily|day)\b/.test(prompt) ? 'day' : 'week';
      if (assistantSummary) assistantSummary.textContent = 'Generating your ' + period + ' summary...';
      request('/api/v1/ai/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period: period })
      }).then(function (summary) {
        if (assistantSummary) assistantSummary.textContent = summary.headline;
      }).catch(function (error) {
        showError(error.message || 'Could not generate an insights summary.');
      });
    });
  }

  var greeting = document.getElementById('insights-greeting');
  if (greeting) greeting.textContent = 'Ready when you are.';
  loadInsights();
})();
