import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import readmeRouter, { TEMPLATES } from '../readmeGenerator.js';

const templateList = Object.values(TEMPLATES);

const getTemplatesHandler = () => {
  const route = readmeRouter.stack.find(
    (layer) => layer.route?.path === '/templates' && layer.route.methods.get
  );
  assert.ok(route, 'GET /templates should be registered');
  return route.route.stack[0].handle;
};

describe('README generator templates', () => {
  test('templates endpoint lists every template', () => {
    let payload;
    getTemplatesHandler()({}, { json: (body) => { payload = body; } });

    assert.equal(payload.success, true);
    assert.equal(payload.templates.length, templateList.length);
    assert.deepEqual(
      payload.templates.map((template) => template.id).sort(),
      templateList.map((template) => template.id).sort()
    );
  });

  test('template ids are unique and fully described', () => {
    const ids = templateList.map((template) => template.id);
    assert.equal(new Set(ids).size, ids.length);

    for (const template of templateList) {
      assert.ok(template.name, `${template.id} needs a name`);
      assert.ok(template.description, `${template.id} needs a description`);
      assert.ok(
        template.promptDirective.length > 200,
        `${template.id} needs substantive prompt instructions`
      );
    }
  });

  test('career-focused templates are available', () => {
    const ids = new Set(templateList.map((template) => template.id));
    for (const id of [
      'student', 'jobseeker', 'aiengineer', 'security', 'mobile', 'manager', 'indie', 'writer',
      'dashboard', 'codemode', 'tabular', 'maintainer', 'designer', 'qa', 'gamedev', 'retro',
    ]) {
      assert.ok(ids.has(id), `missing template: ${id}`);
    }
  });

  test('does not reference the retired streak-stats host', () => {
    for (const template of templateList) {
      assert.ok(
        !template.promptDirective.includes('github-readme-streak-stats.herokuapp.com'),
        `${template.id} still references the retired streak-stats host`
      );
    }
  });
});
