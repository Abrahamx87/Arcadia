"""Ajusta el proyecto Android que crea Capacitor: firma, versión, permisos, iconos y el código nativo de Arcadia.

Uso: python3 apk/preparar.py <carpeta android/> <versión> <número de compilación>
"""
import pathlib
import re
import shutil
import sys

raiz = pathlib.Path(sys.argv[1])
version = sys.argv[2]          # p. ej. 0.36.12
numero = sys.argv[3]           # sube en cada compilación (así Android sabe que es más nueva)
aqui = pathlib.Path(__file__).parent
app = raiz / "app"
main = app / "src/main"


def cambiar(texto, viejo, nuevo, nombre):
    if viejo not in texto:
        sys.exit(f"No encontré {nombre} para ajustar (¿cambió la plantilla de Capacitor?)")
    return texto.replace(viejo, nuevo, 1)


# 1) Versión, firma y librerías
g = (app / "build.gradle").read_text()
g = re.sub(r"versionCode \d+", f"versionCode {numero}", g)
g = re.sub(r'versionName "[^"]*"', f'versionName "{version}"', g)
firma = '''
    signingConfigs {
        arcadia {
            if (System.getenv("ARCADIA_KEYSTORE_FILE")) {
                storeFile file(System.getenv("ARCADIA_KEYSTORE_FILE"))
                storeType "PKCS12"
                storePassword System.getenv("ARCADIA_KEY_PASS")
                keyAlias "arcadia"
                keyPassword System.getenv("ARCADIA_KEY_PASS")
            }
        }
    }
'''
g = cambiar(g, "    buildTypes {", firma + "    buildTypes {", "buildTypes")
g = cambiar(g, "        release {", "        release {\n            signingConfig signingConfigs.arcadia", "release")
g = cambiar(g, "dependencies {", 'dependencies {\n    implementation "androidx.media:media:1.7.0"', "dependencies")
(app / "build.gradle").write_text(g)

# 2) Código nativo (plugin de música, archivos y actualizaciones)
destino = main / "java/com/abraham/arcadia"
destino.mkdir(parents=True, exist_ok=True)
for f in (aqui / "java/com/abraham/arcadia").glob("*.java"):
    shutil.copy(f, destino / f.name)

# 3) Permisos, servicio de música, instalador
m = main / "AndroidManifest.xml"
x = m.read_text()
permisos = [
    "android.permission.RECORD_AUDIO",
    "android.permission.MODIFY_AUDIO_SETTINGS",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
    "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.WAKE_LOCK",
]
extra = "".join(f'    <uses-permission android:name="{p}" />\n' for p in permisos if p not in x)
x = x.replace("</manifest>", extra + "</manifest>")
componentes = '''
        <service android:name=".MediaService" android:exported="false" android:foregroundServiceType="mediaPlayback" />
        <service android:name=".UploadService" android:exported="false" android:foregroundServiceType="dataSync" />
        <receiver android:name=".InstallResultReceiver" android:exported="false" />
'''
if "androidx.core.content.FileProvider" not in x:
    componentes += '''
        <provider android:name="androidx.core.content.FileProvider" android:authorities="${applicationId}.fileprovider"
            android:exported="false" android:grantUriPermissions="true">
            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />
        </provider>
'''
x = cambiar(x, "    </application>", componentes + "    </application>", "</application>")
x = x.replace("<application", '<application android:hardwareAccelerated="true"', 1)
# «Mandar a Arcadia» desde Abraham CT Music abre la app con arcadia://recibir?d=…
recibir = '''
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="arcadia" android:host="recibir" />
            </intent-filter>
'''
i = x.find('android:name=".MainActivity"')
if i < 0:
    i = x.find("android:name=\"com.abraham.arcadia.MainActivity\"")
if i < 0:
    sys.exit("No encontré MainActivity en el manifiesto")
fin = x.find("</activity>", i)
x = x[:fin] + recibir + "        " + x[fin:]
m.write_text(x)

# 4) Recursos: iconos, icono chiquito de la notificación y carpetas que se pueden compartir
res = main / "res"
shutil.rmtree(res / "mipmap-anydpi-v26", ignore_errors=True)
for carpeta in (aqui / "res").iterdir():
    d = res / carpeta.name
    d.mkdir(exist_ok=True)
    for f in carpeta.iterdir():
        shutil.copy(f, d / f.name)
for f in res.glob("mipmap-*/ic_launcher_foreground.png"):
    f.unlink()
(res / "drawable").mkdir(exist_ok=True)
(res / "drawable/ic_stat_arcadia.xml").write_text('''<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
    <path android:fillColor="#FFFFFFFF"
        android:pathData="M3,10h2v4H3z M7,7h2v10H7z M11,3h2v18h-2z M15,7h2v10h-2z M19,10h2v4h-2z" />
</vector>
''')
(res / "xml").mkdir(exist_ok=True)
(res / "xml/file_paths.xml").write_text('''<?xml version="1.0" encoding="utf-8"?>
<paths>
    <cache-path name="cache" path="." />
    <external-path name="external" path="." />
</paths>
''')
print("Android listo:", version, numero)
