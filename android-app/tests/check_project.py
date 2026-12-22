import pathlib, xml.etree.ElementTree as ET
root=pathlib.Path(__file__).resolve().parents[1]
ns='{http://schemas.android.com/apk/res/android}'
m=ET.parse(root/'app/src/main/AndroidManifest.xml').getroot()
features={e.get(ns+'name'):e.get(ns+'required') for e in m.findall('uses-feature')}
assert features['android.software.leanback']=='false'
assert features['android.hardware.touchscreen']=='false'
permissions={e.get(ns+'name') for e in m.findall('uses-permission')}
assert {'android.permission.INTERNET','android.permission.ACCESS_NETWORK_STATE'} <= permissions
app=m.find('application')
assert app.get(ns+'usesCleartextTraffic')=='false'
assert app.get(ns+'banner')
activity=app.find('activity')
filters={category.get(ns+'name') for f in activity.findall('intent-filter') for category in f.findall('category')}
assert {'android.intent.category.LAUNCHER','android.intent.category.LEANBACK_LAUNCHER'} <= filters
source=(root/'app/src/main/java/com/senabhai/exchange/MainActivity.kt').read_text()
for s in ('https://sena-bhai-exchange.onrender.com/','MIXED_CONTENT_NEVER_ALLOW','mediaPlaybackRequiresUserGesture = false','canGoBack()','isFocusableInTouchMode = true'):
    assert s in source, s
assert "applicationId 'com.senabhai.exchange'" in (root/'app/build.gradle').read_text()
print('Universal APK contract passed')
