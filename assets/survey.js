// A workshop's after survey (S12-P3; Phase 1 of the 319 workplan): survey/?s=LINK,
// the link in the thank-you email HABO Invoicing sends the morning after
// (|M1881, |Q1140). The questions come from the Survey Questions tab. Sending
// it brings a green, flashy congratulations and the way into the Bale Class,
// whose link signs that phone in (|M1881, |Q1137).
window.AfterSurvey = { start: function (params) {
  'use strict';

  var root = document.getElementById('after-survey');
  var esc = App.esc;
  var token = (params.get('s') || '').trim();
  var survey = null;
  var answers = {};

  ['gate', 'survey', 'thanks', 'checkin'].forEach(function (k) { var el = document.getElementById(k); if (el) el.hidden = true; });
  root.hidden = false;

  function message(title, text) {
    root.innerHTML = '<section class="card"><h2>' + esc(title) + '</h2><p class="muted">' + esc(text) + '</p></section>';
  }

  function questionHtml(q, i) {
    var head = '<h3>' + (i + 1) + '. ' + esc(q.text) + (q.required ? ' <span class="q-req" aria-label="needed">*</span>' : '') + '</h3>';
    if (q.kind === 'scale') {
      return '<section class="card q-card" data-q="' + esc(q.id) + '">' + head + '<div class="scale-row" role="group" aria-label="1 to 5">' +
        [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="scale-btn" data-v="' + n + '" aria-pressed="false">' + n + '</button>'; }).join('') +
        '</div><div class="scale-ends"><span>1 · ' + esc(q.low) + '</span><span>5 · ' + esc(q.high) + '</span></div></section>';
    }
    if (q.kind === 'choice') {
      return '<section class="card q-card" data-q="' + esc(q.id) + '">' + head +
        q.choices.map(function (c) { return '<button type="button" class="choice" data-v="' + esc(c) + '" aria-pressed="false">' + esc(c) + '</button>'; }).join('') +
        '</section>';
    }
    return '<section class="card q-card" data-q="' + esc(q.id) + '">' + head +
      '<div class="ig"><textarea id="q-' + esc(q.id) + '" aria-label="' + esc(q.text) + '"></textarea></div></section>';
  }

  function form() {
    root.innerHTML = '<section class="card"><h2>' + esc('Thanks for coming, ' + survey.first + '!') + '</h2>' +
      '<p class="muted">' + esc(survey.eventName) + ': a few questions about the workshop. About two minutes. ' +
      'Sending them opens the Bale Class for you.</p></section>' +
      survey.questions.map(questionHtml).join('') +
      '<button class="btn btn-accent" type="button" id="sv-send">Send</button>' +
      '<p class="err" id="sv-err" role="alert"></p>';
    Array.prototype.forEach.call(root.querySelectorAll('.q-card'), function (card) {
      var qid = card.dataset.q;
      Array.prototype.forEach.call(card.querySelectorAll('[data-v]'), function (b) {
        b.addEventListener('click', function () {
          answers[qid] = b.dataset.v;
          Array.prototype.forEach.call(card.querySelectorAll('[data-v]'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        });
      });
    });
    document.getElementById('sv-send').addEventListener('click', send);
  }

  function send() {
    var err = document.getElementById('sv-err');
    err.textContent = '';
    survey.questions.forEach(function (q) {
      if (q.kind === 'written') answers[q.id] = document.getElementById('q-' + q.id).value.trim();
    });
    var missing = survey.questions.filter(function (q) { return q.required && !answers[q.id]; })[0];
    if (missing) {
      err.textContent = 'Please answer: ' + missing.text;
      var card = root.querySelector('.q-card[data-q="' + missing.id.replace(/"/g, '') + '"]');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    App.working('Sending…', App.api('surveySave', { s: token, answers: answers }))
      .then(congrats)
      .catch(function (error) { err.textContent = error.message; });
  }

  // The green, flashy congratulations, and the way into the Bale Class.
  function congrats(res) {
    var sparks = '';
    for (var i = 0; i < 14; i++) {
      sparks += '<span class="congrats-spark" style="left:' + Math.round(5 + Math.random() * 90) + '%;top:' + Math.round(40 + Math.random() * 55) +
        '%;animation-delay:' + (Math.random() * 1.8).toFixed(2) + 's"></span>';
    }
    root.innerHTML = '<section class="card congrats">' + sparks +
      '<div class="congrats-mark" aria-hidden="true">🌱</div>' +
      '<h2>' + esc(res.already ? 'You\'ve already sent your answers, ' + res.first + '!' : 'You\'re a Bale Class gardener, ' + res.first + '!') + '</h2>' +
      '<p>' + (res.already ? 'The Bale Class is open for you.' : 'Thank you. Your answers help us plan the next workshop, and the Bale Class is open for you now.') + '</p>' +
      '<a class="btn" id="sv-bale" href="' + esc(res.bale) + '" target="_top" rel="noopener">Open the Bale Class</a>' +
      '<p class="small" style="margin-top:12px">Grow your bales at home with it: conditioning, temperatures, plantings and notes.</p>' +
      '</section>';
    window.scrollTo(0, 0);
  }

  root.innerHTML = '<section class="card"><p class="muted">Loading…</p></section>';
  if (!App.isConfigured) { message('Not available', 'The survey is not set up yet.'); return; }
  if (!token) { message('Survey not found', 'This link is missing its survey. Please use the link in your email.'); return; }
  App.api('surveyLoad', { s: token })
    .then(function (res) {
      survey = res;
      document.title = 'Survey: ' + res.eventName;
      if (res.answered) congrats({ first: res.first, already: true, bale: res.bale });
      else form();
    })
    .catch(function (error) { message('Survey not found', error.message); });
} };
