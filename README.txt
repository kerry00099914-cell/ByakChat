ByakChat: что внутри

ByakChat-web/        обновлённая веб-часть (замените ею папку www/web в проекте или IPA)
AppIcon.appiconset/  иконки (буква B) для Xcode, заменяют AppIcon в Assets.xcassets

Что нужно поправить в нативной части (в архиве её не было):
1. Info.plist: CFBundleDisplayName = ByakChat и CFBundleName = ByakChat (имя под иконкой).
2. Info.plist: NSPhotoLibraryUsageDescription = "Чтобы прикреплять фото к сообщениям"
   NSCameraUsageDescription = "Чтобы снимать фото для сообщений"
   (без этих ключей выбор фото из галереи/камеры может закрывать приложение).
3. Если собираете IPA вручную, положите иконки icon-120.png (60pt@2x) и icon-180.png (60pt@3x)
   как CFBundleIcons, либо подмените AppIcon в Assets.xcassets на папку из этого архива.
