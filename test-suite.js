const assert = require('assert');
const http = require('http');

function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

const R = { passed: 0, failed: 0, failures: [], assertions: [] };

function assert0(name, passed, expected, actual, msg = '') {
  R.assertions.push({ name, passed, expected, actual, msg });
  if (passed) { R.passed++; console.log(`  ✅ ${name}`); }
  else {
    R.failed++; R.failures.push({ name, expected, actual, msg });
    console.log(`  ❌ ${name}\n     期望: ${expected}\n     实际: ${actual}${msg ? '\n     ' + msg : ''}`);
  }
}

async function runTests() {
  console.log('\n' + '='.repeat(70));
  console.log('  星盘导航框架重构 - 自动化测试套件');
  console.log('='.repeat(70));

  console.log('\n📋 模块1: AncientNavigation框架类单元测试');
  console.log('-'.repeat(70));

  const { CelestialBody, MeasurementError, WeatherCondition, LatitudeCalculator, NavigationObservation, AncientNavigation } = require('./navigation-framework');

  const nav = new AncientNavigation();
  const poleStar = nav.getCelestialBody('北极星');
  const sun = nav.getCelestialBody('太阳');
  const vega = nav.getCelestialBody('织女星');

  assert0('1.1 CelestialBody识别北极星', poleStar && poleStar.isPoleStar(), 'isPoleStar(): true', `${poleStar?.isPoleStar()}`, '北极星赤纬>85°');
  assert0('1.2 CelestialBody识别太阳', sun && sun.isSun(), 'isSun(): true', `${sun?.isSun()}`, '太阳类型为sun');
  assert0('1.3 CelestialBody织女星非极星', vega && !vega.isPoleStar(), 'isPoleStar(): false', `${vega?.isPoleStar()}`, '织女星赤纬<85°');
  assert0('1.4 天体可见性-晴朗', poleStar.isVisible(new WeatherCondition('晴朗')), 'isVisible(晴朗): true', `${poleStar.isVisible(new WeatherCondition('晴朗'))}`, '晴朗可见');
  assert0('1.5 天体可见性-阴天', !poleStar.isVisible(new WeatherCondition('阴天')), 'isVisible(阴天): false', `${poleStar.isVisible(new WeatherCondition('阴天'))}`, '阴天不可见');

  console.log('\n📋 模块2: MeasurementError高斯误差模型测试');
  console.log('-'.repeat(70));

  const errModel = new MeasurementError({ instrumentBase: 0.5, humanBase: 1.0 });
  const samples = [];
  for (let i = 0; i < 100; i++) samples.push(errModel.generate('晴朗'));
  const mean = samples.reduce((s, v) => s + v, 0) / samples.length;
  const std = Math.sqrt(samples.reduce((s, v) => s + (v - mean) ** 2, 0) / samples.length);

  assert0('2.1 高斯误差均值接近0', Math.abs(mean) < 0.5, '|mean| < 0.5', `mean = ${mean.toFixed(3)}`, '100次采样均值应接近0');
  assert0('2.2 高斯误差标准差>0', std > 0.1, 'std > 0.1', `std = ${std.toFixed(3)}`, '误差应有一定离散度');
  assert0('2.3 天气乘数-晴朗', errModel._weatherMultiplier('晴朗'), '1.0', `${errModel._weatherMultiplier('晴朗')}`, '晴朗不放大误差');
  assert0('2.4 天气乘数-多云', errModel._weatherMultiplier('多云'), '2.5', `${errModel._weatherMultiplier('多云')}`, '多云放大误差2.5倍');
  assert0('2.5 天气乘数-阴天', errModel._weatherMultiplier('阴天'), 'Infinity', `${errModel._weatherMultiplier('阴天')}`, '阴天误差无穷大');

  const cloudySamples = [];
  for (let i = 0; i < 100; i++) cloudySamples.push(errModel.generate('多云'));
  const cloudyStd = Math.sqrt(cloudySamples.reduce((s, v) => s + (v - cloudySamples.reduce((a, b) => a + b, 0) / 100) ** 2, 0) / 100);
  assert0('2.6 多云误差标准差>晴朗', cloudyStd > std * 1.5, `cloudyStd > ${std.toFixed(2)}*1.5`, `cloudyStd = ${cloudyStd.toFixed(3)}`, '多云天气误差波动更大');

  const forClear = MeasurementError.forWeather('晴朗');
  const forCloudy = MeasurementError.forWeather('多云');
  const forOvercast = MeasurementError.forWeather('阴天');
  assert0('2.7 forWeather工厂-晴朗', forClear !== null, '非null', `${forClear}`, '晴朗应返回误差模型');
  assert0('2.8 forWeather工厂-多云', forCloudy !== null, '非null', `${forCloudy}`, '多云应返回误差模型');
  assert0('2.9 forWeather工厂-阴天', forOvercast === null, 'null', `${forOvercast}`, '阴天应返回null表示不可观测');

  console.log('\n📋 模块3: WeatherCondition天气模型测试');
  console.log('-'.repeat(70));

  const clear = new WeatherCondition('晴朗');
  const cloudy = new WeatherCondition('多云');
  const overcast = new WeatherCondition('阴天');

  assert0('3.1 晴朗canObserve', clear.canObserve(), 'true', `${clear.canObserve()}`, 'visibility=1.0≥0.6');
  assert0('3.2 多云canObserve', cloudy.canObserve(), 'true', `${cloudy.canObserve()}`, 'visibility=0.6≥0.6');
  assert0('3.3 阴天canObserve', !overcast.canObserve(), 'false', `${overcast.canObserve()}`, 'visibility=0<0.6');
  assert0('3.4 晴朗属性', clear.visibility === 1 && clear.cloudCover === 0 && clear.starOpacity === 1, 'vis=1,cloud=0,star=1', `vis=${clear.visibility},cloud=${clear.cloudCover},star=${clear.starOpacity}`);
  assert0('3.5 多云属性', cloudy.visibility === 0.6 && cloudy.cloudCover === 0.5 && cloudy.starOpacity === 0.3, 'vis=0.6,cloud=0.5,star=0.3', `vis=${cloudy.visibility},cloud=${cloudy.cloudCover},star=${cloudy.starOpacity}`);
  assert0('3.6 阴天属性', overcast.visibility === 0 && overcast.cloudCover === 1 && overcast.starOpacity === 0, 'vis=0,cloud=1,star=0', `vis=${overcast.visibility},cloud=${overcast.cloudCover},star=${overcast.starOpacity}`);
  assert0('3.7 随机天气转换', ['晴朗', '多云', '阴天'].includes(WeatherCondition.randomTransition()), '合法天气名', WeatherCondition.randomTransition(), '随机转换应返回合法天气');

  console.log('\n📋 模块4: LatitudeCalculator计算模型测试');
  console.log('-'.repeat(70));

  const poleLat = LatitudeCalculator.calculate(45, 89.2641, 0, poleStar);
  assert0('4.1 北极星零误差', Math.abs(poleLat - 45) < 0.01, '≈45°', `${poleLat.toFixed(4)}°`, '北极星纬度≈高度角');

  const poleLatErr = LatitudeCalculator.calculate(45, 89.2641, 1.5, poleStar);
  assert0('4.2 北极星含误差', Math.abs(poleLatErr - 46.5) < 0.01, '≈46.5°', `${poleLatErr.toFixed(4)}°`, '北极星纬度=高度角+误差');

  const sunLat = LatitudeCalculator.calculate(60, 23.44, 0, sun);
  assert0('4.3 太阳零误差范围', sunLat >= -90 && sunLat <= 90, '∈[-90,90]', `${sunLat.toFixed(2)}°`, '太阳纬度在有效范围内');

  const clampLat = LatitudeCalculator.calculate(90, 89.2641, 2, poleStar);
  assert0('4.4 纬度上限钳位', clampLat <= 90, '≤90°', `${clampLat.toFixed(2)}°`, '纬度不应超过90°');

  console.log('\n📋 模块5: NavigationObservation观测流程测试');
  console.log('-'.repeat(70));

  const obsClear = new NavigationObservation({ celestialBody: poleStar, altitude: 40, weather: '晴朗' });
  obsClear.execute();
  assert0('5.1 晴天观测未被阻断', !obsClear.blocked, 'blocked: false', `${obsClear.blocked}`, '晴天观测应成功');
  assert0('5.2 晴天观测有误差值', obsClear.error !== null, 'error ≠ null', `${obsClear.error}`, '晴天观测应有误差');
  assert0('5.3 晴天观测有纬度', obsClear.calculatedLatitude !== null, 'lat ≠ null', `${obsClear.calculatedLatitude}`, '晴天观测应计算纬度');

  const obsOvercast = new NavigationObservation({ celestialBody: poleStar, altitude: 40, weather: '阴天' });
  obsOvercast.execute();
  assert0('5.4 阴天观测被阻断', obsOvercast.blocked, 'blocked: true', `${obsOvercast.blocked}`, '阴天观测应被阻断');
  assert0('5.5 阴天无纬度', obsOvercast.calculatedLatitude === null, 'lat: null', `${obsOvercast.calculatedLatitude}`, '阴天无计算纬度');

  const resp = obsClear.toResponse();
  assert0('5.6 响应格式-晴朗', resp.celestialBody === '北极星' && resp.blocked === false && typeof resp.calculatedLatitude === 'number', '含celestialBody+latitude+blocked:false', `blocked=${resp.blocked}, lat=${resp.calculatedLatitude}`);
  const respBlocked = obsOvercast.toResponse();
  assert0('5.7 响应格式-阴天', respBlocked.blocked === true && respBlocked.calculatedLatitude === null && respBlocked.blockReason, 'blocked+null lat+reason', `blocked=${respBlocked.blocked}, reason=${respBlocked.blockReason}`);

  console.log('\n📋 模块6: AncientNavigation统一接口测试');
  console.log('-'.repeat(70));

  const clearResult = nav.observe({ celestialBodyName: '北极星', altitude: 35, weather: '晴朗' });
  assert0('6.1 统一观测-晴朗', !clearResult.blocked && typeof clearResult.calculatedLatitude === 'number', '成功计算纬度', `blocked=${clearResult.blocked}, lat=${clearResult.calculatedLatitude}`);

  const overcastResult = nav.observe({ celestialBodyName: '北极星', altitude: 35, weather: '阴天' });
  assert0('6.2 统一观测-阴天阻断', overcastResult.blocked, 'blocked: true', `${overcastResult.blocked}`);

  const invalidBody = nav.observe({ celestialBodyName: '不存在星', altitude: 45, weather: '晴朗' });
  assert0('6.3 统一观测-无效天体', invalidBody.blocked, 'blocked: true', `${invalidBody.blocked}`, '未知天体应阻断');

  const invalidAlt = nav.observe({ celestialBodyName: '北极星', altitude: 100, weather: '晴朗' });
  assert0('6.4 统一观测-无效高度角', invalidAlt.blocked, 'blocked: true', `${invalidAlt.blocked}`, '高度角>90°应阻断');

  const bodies = nav.getAllCelestialBodies();
  assert0('6.5 天体列表完整性', bodies.length === 4, '4个天体', `${bodies.length}个`);

  console.log('\n📋 模块7: API端点集成测试');
  console.log('-'.repeat(70));

  const apiObserve = await httpRequest({ hostname: 'localhost', port: 5173, path: '/api/navigate/observe', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { celestialBodyName: '北极星', altitude: 42, weather: '晴朗' });
  assert0('7.1 /api/navigate/observe-晴朗', apiObserve.status === 200 && !apiObserve.data.blocked, '200+成功', `status=${apiObserve.status}, blocked=${apiObserve.data.blocked}`);

  const apiOvercast = await httpRequest({ hostname: 'localhost', port: 5173, path: '/api/navigate/observe', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { celestialBodyName: '北极星', altitude: 42, weather: '阴天' });
  assert0('7.2 /api/navigate/observe-阴天', apiOvercast.data.blocked === true, 'blocked: true', `${apiOvercast.data.blocked}`);

  const apiLegacy = await httpRequest({ hostname: 'localhost', port: 5173, path: '/api/calculate-latitude', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { celestialBody: '北极星', altitude: 42, declination: 89.2641, weather: '晴朗' });
  assert0('7.3 /api/calculate-latitude兼容', apiLegacy.status === 200 && !apiLegacy.data.blocked, '200+成功', `status=${apiLegacy.status}, blocked=${apiLegacy.data.blocked}`, '旧API应保持兼容');

  const apiLog = await httpRequest({ hostname: 'localhost', port: 5173, path: '/api/navigate/log', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { celestial_body: '北极星', measured_altitude: 42, calculated_latitude: 42.5, actual_latitude: 42, deviation: 0.5, ship_name: '重构测试', weather: '晴朗', measurement_error: 0.5, longitude: 120, heading: '北', notes: '框架重构测试' });
  assert0('7.4 /api/navigate/log保存', apiLog.data.success === true, 'success: true', `${apiLog.data.success}`);

  const apiTrack = await httpRequest({ hostname: 'localhost', port: 5173, path: '/api/route-track', method: 'GET' });
  assert0('7.5 /api/route-track航迹', apiTrack.status === 200 && Array.isArray(apiTrack.data.waypoints), '200+waypoints数组', `status=${apiTrack.status}`);

  console.log('\n' + '='.repeat(70));
  console.log('  测试结果汇总');
  console.log('='.repeat(70));
  console.log(`  ✅ 通过: ${R.passed}`);
  console.log(`  ❌ 失败: ${R.failed}`);
  console.log(`  📊 总计: ${R.passed + R.failed}`);
  console.log('='.repeat(70));

  if (R.failures.length > 0) {
    console.log('\n❌ 失败用例明细');
    console.log('-'.repeat(70));
    R.failures.forEach((f, i) => {
      console.log(`  ${i + 1}. ${f.name}`);
      console.log(`     期望: ${f.expected}`);
      console.log(`     实际: ${f.actual}`);
      if (f.msg) console.log(`     说明: ${f.msg}`);
    });
  }

  console.log('\n📋 完整断言清单');
  console.log('-'.repeat(70));
  R.assertions.forEach((a, i) => console.log(`${a.passed ? '✅' : '❌'} ${i + 1}. ${a.name}`));

  console.log('\n' + '='.repeat(70));
  process.exit(R.failed > 0 ? 1 : 0);
}

runTests().catch(e => { console.error(e); process.exit(1); });
