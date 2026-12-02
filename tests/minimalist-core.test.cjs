const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../assets/planner-core.js');
const places=require('../maps/japan-food-places.json').places;
test('food markers resolve an unambiguous shortened name without inventing a rating',()=>{
  assert.equal(core.matchPlace({name:'Sakura Tei',kind:'food'},places)?.id,'harajuku_sakura_tei');
  assert.equal(core.matchPlace({name:'Sakura Tei',kind:'garden'},places),undefined);
  assert.equal(core.matchPlace({name:'Обед',kind:'food'},places),undefined);
  assert.equal(core.matchPlace({name:'Cafe',kind:'food'},[{id:'a',name:'Cafe Tokyo'},{id:'b',name:'Cafe Kyoto'}]),undefined);
});
test('localized food pin titles resolve using unambiguous original map queries',()=>{
  for(const [name,query,id] of [
    ['Benkei в Асакусе','Ramen Benkei Asakusa Honten Asakusa Tokyo','benkei_asakusa_honten'],
    ['Dekitateya в KITTE','Dekitateya KITTE Marunouchi Tokyo','dekitateya_kitte_marunouchi'],
    ['Katsukura у Сандзё','Katsukura Tonkatsu Sanjo Main Store Kyoto','katsukura_sanjo_honten'],
    ['FamilyMart Намбанакa','ファミリーマート 難波中一丁目店 大阪市浪速区難波中1-15-21','familymart_nambanaka_1chome']
  ])assert.equal(core.matchPlace({name,query,kind:'food'},places)?.id,id);
});
