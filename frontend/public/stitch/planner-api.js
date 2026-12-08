(function () {
  var status = document.getElementById('planner-api-status');
  var latestPlan = null;
  var timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  var weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

  function showError(message) {
    status.textContent = message;
    status.hidden = false;
  }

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
        console.error('Could not read the planner API error response.', error);
      }
      throw new Error(message);
    }
    return response.status === 204 ? null : response.json();
  }

  function localDate(value) {
    var parts = value.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 12);
  }

  function formatDate(value, options) {
    return localDate(value).toLocaleDateString(undefined, options);
  }

  function makeBlock(block) {
    var card = document.createElement('div');
    card.className = 'p-sm rounded-md bg-surface-container-lowest border border-outline-variant flex flex-col gap-xs';
    var slot = document.createElement('span');
    slot.className = 'font-label text-label-sm text-primary tabular-nums';
    slot.textContent = block.slot + ' · ' + block.minutes + 'm focus';
    var title = document.createElement('span');
    title.className = 'font-title text-title-sm text-on-surface';
    title.textContent = block.title;
    card.append(slot, title);
    return card;
  }

  function makeAgendaItem(block) {
    var item = document.createElement('li');
    item.className = 'flex items-center justify-between gap-md p-md rounded-md bg-surface-container-low';
    var details = document.createElement('div');
    details.className = 'flex items-center gap-md';
    var slot = document.createElement('span');
    slot.className = 'font-label text-label-md text-primary tabular-nums w-24 shrink-0';
    slot.textContent = block.slot;
    var task = document.createElement('span');
    task.className = 'font-title text-title-sm text-on-surface';
    task.textContent = block.title + ' (' + block.minutes + 'm)';
    details.append(slot, task);
    var badge = document.createElement('span');
    badge.className = 'px-md py-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm';
    badge.textContent = 'Focus';
    item.append(details, badge);
    return item;
  }

  function updateWeek(plan) {
    var weekHeading = document.querySelector('#planner-weekly-view header h2');
    if (weekHeading) {
      weekHeading.textContent = 'Week of ' + formatDate(plan.date, {
        month: 'short',
        day: 'numeric'
      });
    }
    var weeklyGrid = document.querySelector('#planner-weekly-view > div > .grid');
    if (weeklyGrid) {
      var today = localDate(plan.date);
      var monday = new Date(today);
      monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
      Array.from(weeklyGrid.children).forEach(function (column, index) {
        var date = new Date(monday);
        date.setDate(monday.getDate() + index);
        var current = date.toISOString().slice(0, 10) === plan.date;
        column.replaceChildren();
        var heading = document.createElement('div');
        heading.className = 'flex items-center justify-between';
        var label = document.createElement('span');
        label.className = 'font-title text-title-sm ' + (current ? 'text-primary' : 'text-on-surface');
        label.textContent = weekdayNames[index] + ' ' + date.getDate();
        heading.appendChild(label);
        if (current) {
          var todayBadge = document.createElement('span');
          todayBadge.className = 'px-sm py-xs rounded-full bg-primary text-on-primary font-label text-label-sm';
          todayBadge.textContent = 'Today';
          heading.appendChild(todayBadge);
        }
        column.appendChild(heading);
        if (current) {
          var blocks = plan.blocks;
          if (!blocks.length) {
            var empty = document.createElement('p');
            empty.className = 'font-body text-body-sm text-on-surface-variant';
            empty.textContent = 'No focus blocks planned.';
            column.appendChild(empty);
          } else {
            blocks.forEach(function (block) {
              column.appendChild(makeBlock(block));
            });
          }
        }
      });
    }

    var agenda = document.querySelector('#planner-weekly-view article ul');
    if (agenda) {
      agenda.replaceChildren();
      if (!plan.blocks.length) {
        var emptyItem = document.createElement('li');
        emptyItem.className = 'font-body text-body-sm text-on-surface-variant p-md';
        emptyItem.textContent = 'Your agenda is clear. Add tasks to see focus blocks here.';
        agenda.appendChild(emptyItem);
      } else {
        plan.blocks.forEach(function (block) {
          agenda.appendChild(makeAgendaItem(block));
        });
      }
    }

    var articles = document.querySelectorAll('#planner-weekly-view .grid article');
    var recommendation = articles[1];
    if (recommendation) {
      var heading = recommendation.querySelector('h2');
      var description = recommendation.querySelector('p');
      if (heading) {
        heading.textContent = plan.blocks.length
          ? plan.blocks[0].slot + ' · ' + plan.blocks[0].minutes + ' minutes'
          : 'No focus block available';
      }
      if (description) {
        description.textContent = plan.blocks.length
          ? plan.blocks[0].title + ' is next in your capacity-aware plan.'
          : 'Add an active task and your planner will find a focus block.';
      }
      var acceptButton = document.getElementById('accept-slot-btn');
      if (acceptButton) {
        acceptButton.textContent = plan.blocks.length ? 'Start planned task' : 'No task to start';
        acceptButton.disabled = !plan.blocks.length;
      }
    }
  }

  function updateMonth(plan) {
    var monthSection = document.getElementById('planner-monthly-view');
    if (!monthSection) return;
    var date = localDate(plan.date);
    var heading = monthSection.querySelector('header h2');
    var scheduledCount = monthSection.querySelector('header span');
    if (heading) {
      heading.textContent = date.toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric'
      });
    }
    if (scheduledCount) {
      scheduledCount.textContent = plan.blocks.length + ' scheduled focus blocks today';
    }
    var grid = monthSection.querySelectorAll('.grid')[1];
    if (!grid) return;
    grid.replaceChildren();
    var year = date.getFullYear();
    var month = date.getMonth();
    var firstDay = new Date(year, month, 1, 12);
    var offset = (firstDay.getDay() + 6) % 7;
    var dayCount = new Date(year, month + 1, 0).getDate();
    for (var blank = 0; blank < offset; blank += 1) {
      var empty = document.createElement('div');
      empty.className = 'p-md rounded-md bg-surface-container-low min-h-[76px]';
      grid.appendChild(empty);
    }
    for (var day = 1; day <= dayCount; day += 1) {
      var cell = document.createElement('div');
      var isToday = day === date.getDate();
      cell.className = isToday
        ? 'p-md rounded-md bg-primary-container border border-violet-accent min-h-[76px] flex flex-col justify-between'
        : 'p-md rounded-md bg-surface-container-low min-h-[76px] font-label text-label-sm';
      var number = document.createElement('span');
      number.className = 'font-title text-title-sm ' + (isToday ? 'text-primary' : 'text-on-surface');
      number.textContent = String(day);
      cell.appendChild(number);
      if (isToday && plan.blocks.length) {
        var blocks = document.createElement('span');
        blocks.className = 'px-xs py-xs rounded-sm bg-primary text-on-primary font-label text-label-sm truncate';
        blocks.textContent = plan.blocks.length + ' blocks';
        cell.appendChild(blocks);
      }
      grid.appendChild(cell);
    }
  }

  function render(plan) {
    latestPlan = plan;
    var summary = document.querySelector('main > header > div > p');
    if (summary) {
      summary.textContent = formatDate(plan.date, {
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      }) + ' · ' + (plan.scheduled_minutes / 60).toFixed(1) + ' hrs of focus planned';
    }
    var capacityBadge = document.querySelector('#planner-weekly-view header span');
    if (capacityBadge) {
      capacityBadge.textContent = plan.is_work_day
        ? plan.remaining_minutes + 'm capacity remaining'
        : 'Non-work day';
    }
    updateWeek(plan);
    updateMonth(plan);
  }

  async function loadPlan() {
    status.hidden = true;
    try {
      var plan = await request('/api/v1/planner/today?timezone=' + encodeURIComponent(timezone));
      render(plan);
    } catch (error) {
      var dateParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(new Date()).reduce(function (result, part) {
        if (part.type !== 'literal') result[part.type] = part.value;
        return result;
      }, {});
      render({
        date: dateParts.year + '-' + dateParts.month + '-' + dateParts.day,
        timezone: timezone,
        is_work_day: false,
        daily_capacity_minutes: 0,
        scheduled_minutes: 0,
        remaining_minutes: 0,
        energy_peak: 'morning',
        blocks: [],
        at_risk: []
      });
      showError(error.message || 'Could not load today’s plan.');
    }
  }

  var scheduleButton = document.getElementById('ai-slot-btn');
  if (scheduleButton) scheduleButton.addEventListener('click', loadPlan);

  var acceptButton = document.getElementById('accept-slot-btn');
  if (acceptButton) {
    acceptButton.disabled = true;
    acceptButton.addEventListener('click', function () {
      if (!latestPlan || !latestPlan.blocks.length) return;
      var taskId = latestPlan.blocks[0].task_id;
      request('/api/v1/tasks/' + taskId + '/start', { method: 'POST' })
        .then(loadPlan)
        .catch(function (error) {
          showError(error.message || 'Could not start the planned task.');
        });
    });
  }

  loadPlan();
})();
