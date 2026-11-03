import assert from 'node:assert/strict';
import test from 'node:test';

import { ageFromBirthDate, birthDateToISO, profileForm, profilePatch, validateProfile } from './profile.ts';

const today = new Date(2026, 10, 3);
const user = { birth_date: '1997-05-14', sex: 'female', height: 168, weight: 61, level: 'intermediate' };


test('âge calculé avant, le jour et après un anniversaire', () => {
  assert.equal(ageFromBirthDate('1997-11-04', today), '28');
  assert.equal(ageFromBirthDate('1997-11-03', today), '29');
  assert.equal(ageFromBirthDate('1997-05-14', today), '29');
  assert.equal(ageFromBirthDate(null, today), '');
});

test('la date enregistrée est préremplie au format français et reste inchangée', () => {
  assert.equal(profileForm(user).birthDate, '14/05/1997');
  assert.deepEqual(profilePatch(profileForm(user), user), {});
});

test('modifier uniquement le poids conserve les autres champs', () => {
  const form = { ...profileForm(user), weight: '60,5' };
  assert.deepEqual(validateProfile(form, today), {});
  assert.deepEqual(profilePatch(form, user), { weight: 60.5 });
});

test('la date de naissance exacte est envoyée en ISO et détermine l’âge', () => {
  const form = { ...profileForm(user), birthDate: '12/07/1996' };
  assert.deepEqual(validateProfile(form, today), {});
  const patch = profilePatch(form, user);
  assert.equal(patch.birth_date, '1996-07-12');
  assert.equal(ageFromBirthDate(patch.birth_date, today), '30');
});

test('la conversion valide les jours réels et les années bissextiles', () => {
  assert.equal(birthDateToISO('29/02/2000'), '2000-02-29');
  for (const input of ['29/02/2001', '31/04/2000', '00/01/1997', '14/13/1997', '1997-05-14', '14/05/97', 'abc']) {
    assert.equal(birthDateToISO(input), null);
    assert.ok(validateProfile({ ...profileForm(user), birthDate: input }, today).birthDate);
  }
});

test('les dates futures et les âges supérieurs à 120 ans sont refusés', () => {
  for (const birthDate of ['04/11/2026', '01/01/1800']) {
    assert.ok(validateProfile({ ...profileForm(user), birthDate }, today).birthDate);
  }
  for (const birthDate of ['03/11/2026', '03/11/1906']) {
    assert.deepEqual(validateProfile({ ...profileForm(user), birthDate }, today), {});
  }
});

test('vider les champs facultatifs les efface explicitement', () => {
  const form = { birthDate: '', sex: '', height: '', weight: '', level: '' };
  assert.deepEqual(validateProfile(form, today), {});
  assert.deepEqual(profilePatch(form, user), { birth_date: null, height: null, weight: null, sex: null, level: null });
});

test('les valeurs hors limites ou invalides sont refusées', () => {
  for (const height of ['0', '29', '301', '-1', '1e2', 'NaN', 'Infinity']) {
    assert.ok(validateProfile({ ...profileForm(user), height }, today).height);
  }
  for (const weight of ['0', '0,5', '701', '-1', 'abc', 'Infinity']) {
    assert.ok(validateProfile({ ...profileForm(user), weight }, today).weight);
  }
});

test('les bornes API et les décimales françaises sont acceptées', () => {
  for (const form of [
    { birthDate: '', sex: '', height: '30', weight: '1', level: '' },
    { birthDate: '03/11/1906', sex: 'male', height: '300', weight: '700', level: 'advanced' },
    { birthDate: '14/05/1997', sex: 'female', height: '168,5', weight: '61,5', level: 'intermediate' },
  ]) assert.deepEqual(validateProfile(form, today), {});
});

test('les anciennes valeurs françaises sont affichées sans réécriture', () => {
  const previous = { ...user, level: 'Débutant', sex: 'Femme' };
  const form = profileForm(previous);
  assert.equal(form.level, 'beginner');
  assert.equal(form.sex, 'female');
  assert.deepEqual(profilePatch(form, previous), {});
});

test('les niveaux et sexes inconnus existants sont préservés', () => {
  const previous = { ...user, level: 'expert', sex: 'non-binaire' };
  const form = profileForm(previous);
  assert.equal(form.level, 'expert');
  assert.equal(form.sex, 'non-binaire');
  assert.deepEqual(profilePatch(form, previous), {});
});
