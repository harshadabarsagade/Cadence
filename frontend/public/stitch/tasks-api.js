(function () {
  var status = document.getElementById('task-api-status');

  var list = document.getElementById('tasks-list-ul');
  var titleInput = document.getElementById('inline-task-title');
  var priorityInput = document.getElementById('inline-task-priority');
  var tasks = [];
  var selectedPriority = 'All';
  var sortDescending = true;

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
        console.error('Could not read the task API error response.', error);
      }
      throw new Error(message);
    }
    return response.status === 204 ? null : response.json();
  }

  function priorityClass(priority) {
    if (priority === 'urgent' || priority === 'high') {
      return 'bg-error-container text-on-error-container';
    }
    if (priority === 'medium') {
      return 'bg-warning-container text-on-warning-container';
    }
    return 'bg-primary-container text-on-primary-container';
  }

  function statusLabel(taskStatus) {
    if (taskStatus === 'done') return 'Done';
    if (taskStatus === 'in_progress') return 'In Progress';
    return 'To Do';
  }

  function makeTaskRow(task) {
    var done = task.status === 'done';
    var item = document.createElement('li');
    item.className = 'task-item flex items-center justify-between gap-md p-lg rounded-md bg-surface-container-low';
    item.dataset.taskId = task.id;
    item.dataset.priority = task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
    item.dataset.status = statusLabel(task.status);
    item.dataset.done = String(done);

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'task-toggle-btn flex items-center gap-md min-w-0 flex-1 text-left';
    var icon = document.createElement('span');
    icon.className = 'task-icon material-symbols-outlined text-[22px] shrink-0 ' + (done ? 'text-primary' : 'text-on-surface-variant');
    icon.textContent = done ? 'check_box' : 'check_box_outline_blank';
    icon.setAttribute('aria-hidden', 'true');
    if (done) icon.style.fontVariationSettings = "'FILL' 1";
    var details = document.createElement('div');
    details.className = 'flex flex-col min-w-0';
    var label = document.createElement('span');
    label.className = 'task-label font-title text-title-md truncate ' + (done ? 'text-on-surface-variant line-through' : 'text-on-surface');
    label.textContent = task.title;
    var description = document.createElement('span');
    description.className = 'font-body text-body-sm text-on-surface-variant';
    description.textContent = task.estimated_minutes ? task.estimated_minutes + ' minutes' : 'No estimate';
    details.append(label, description);
    toggle.append(icon, details);

    var badges = document.createElement('div');
    badges.className = 'flex items-center gap-sm shrink-0';
    var state = document.createElement('span');
    state.className = 'px-md py-xs rounded-full font-label text-label-sm ' + (done
      ? 'bg-success-container text-on-success-container'
      : task.status === 'in_progress'
        ? 'bg-primary-container text-on-primary-container'
        : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant');
    state.textContent = statusLabel(task.status);
    badges.appendChild(state);
    if (!done) {
      var priority = document.createElement('span');
      priority.className = 'px-md py-xs rounded-full font-label text-label-md ' + priorityClass(task.priority);
      priority.textContent = task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
      badges.appendChild(priority);
    }
    item.append(toggle, badges);
    return item;
  }

  function makeKanbanCard(task) {
    var card = document.createElement('div');
    card.className = 'p-lg rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-sm';
    var badgeRow = document.createElement('div');
    badgeRow.className = 'flex items-center justify-between gap-sm';
    var priority = document.createElement('span');
    priority.className = 'px-sm py-xs rounded-full font-label text-label-sm ' + priorityClass(task.priority);
    priority.textContent = task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
    var minutes = document.createElement('span');
    minutes.className = 'font-body text-body-sm text-on-surface-variant';
    minutes.textContent = task.estimated_minutes ? task.estimated_minutes + 'm' : '';
    badgeRow.append(priority, minutes);
    var label = document.createElement('p');
    label.className = 'font-title text-title-sm text-on-surface';
    label.textContent = task.title;
    card.append(badgeRow, label);
    return card;
  }

  function renderTasks() {
    if (!list) return;
    var priorityCounts = { All: tasks.length, High: 0, Medium: 0, Low: 0 };
    tasks.forEach(function (task) {
      var key = task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
      if (key in priorityCounts) priorityCounts[key] += 1;
    });
    document.querySelectorAll('.priority-filter-btn').forEach(function (button) {
      var key = button.getAttribute('data-priority-filter');
      button.textContent = key + ' (' + (priorityCounts[key] || 0) + ')';
    });

    var sorted = tasks.slice().sort(function (a, b) {
      var rank = { urgent: 4, high: 3, medium: 2, low: 1 };
      return sortDescending
        ? rank[b.priority] - rank[a.priority]
        : rank[a.priority] - rank[b.priority];
    });
    list.replaceChildren();
    var visible = sorted.filter(function (task) {
      return selectedPriority === 'All' ||
        task.priority.toLowerCase() === selectedPriority.toLowerCase();
    });
    if (visible.length === 0) {
      var empty = document.createElement('li');
      empty.className = 'font-body text-body-sm text-on-surface-variant p-md';
      empty.textContent = tasks.length ? 'No tasks match this priority.' : 'No tasks yet. Add a task above to get started.';
      list.appendChild(empty);
    } else {
      visible.forEach(function (task) { list.appendChild(makeTaskRow(task)); });
    }

    var activeCount = tasks.filter(function (task) { return task.status !== 'done'; }).length;
    var countBadge = document.getElementById('list-count-badge');
    if (countBadge) countBadge.textContent = activeCount + ' remaining';

    var columns = document.querySelectorAll('#tasks-kanban-view > div');
    var columnStatuses = ['todo', 'in_progress', 'done'];
    columns.forEach(function (column, index) {
      var count = column.querySelector('header span');
      var container = column.querySelector(':scope > div.flex.flex-col.gap-sm');
      var columnTasks = tasks.filter(function (task) { return task.status === columnStatuses[index]; });
      if (count) count.textContent = String(columnTasks.length);
      if (container) {
        container.replaceChildren();
        if (!columnTasks.length) {
          var empty = document.createElement('p');
          empty.className = 'font-body text-body-sm text-on-surface-variant';
          empty.textContent = 'No tasks';
          container.appendChild(empty);
        } else {
          columnTasks.forEach(function (task) { container.appendChild(makeKanbanCard(task)); });
        }
      }
    });
  }

  async function loadTasks() {
    status.hidden = true;
    try {
      var result = await request('/api/v1/tasks/?page=1&page_size=100');
      tasks = result.data;
      renderTasks();
    } catch (error) {
      tasks = [];
      renderTasks();
      showError(error.message || 'Could not load tasks from the server.');
    }
  }

  document.addEventListener('submit', function (event) {
    if (event.target !== document.getElementById('inline-create-task-form')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    var title = titleInput.value.trim();
    if (!title) return;
    request('/api/v1/tasks/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: title,
        priority: (priorityInput.value || 'Medium').toLowerCase(),
        status: 'todo'
      })
    }).then(function () {
      titleInput.value = '';
      return loadTasks();
    }).catch(function (error) {
      showError(error.message || 'Could not create the task.');
    });
  }, true);

  document.addEventListener('click', function (event) {
    var button = event.target.closest('.task-toggle-btn');
    if (!button) return;
    var item = button.closest('[data-task-id]');
    if (!item) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    var task = tasks.find(function (entry) { return entry.id === item.dataset.taskId; });
    if (!task) return;
    var requestUrl = task.status === 'done'
      ? '/api/v1/tasks/' + task.id
      : '/api/v1/tasks/' + task.id + '/complete';
    var options = task.status === 'done'
      ? { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'todo' }) }
      : { method: 'POST' };
    request(requestUrl, options).then(loadTasks).catch(function (error) {
      showError(error.message || 'Could not update the task.');
    });
  }, true);

  document.querySelectorAll('.priority-filter-btn').forEach(function (button) {
    button.addEventListener('click', function () {
      selectedPriority = button.getAttribute('data-priority-filter') || 'All';
      renderTasks();
    });
  });
  var sortButton = document.getElementById('sort-priority-btn');
  if (sortButton) {
    sortButton.addEventListener('click', function () {
      sortDescending = !sortDescending;
      var label = document.getElementById('sort-priority-label');
      if (label) label.textContent = sortDescending ? 'Sort: Priority (High first)' : 'Sort: Priority (Low first)';
      renderTasks();
    });
  }

  loadTasks();
})();
