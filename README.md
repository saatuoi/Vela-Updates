# Vela

A drawing and animation studio for Windows, with an iPad companion.

- Procreate brush import (.brush, .brushset), Brush Studio, brush titles, favorites and pins
- Lasso, selection, transform with warp and advanced mesh, pen tool
- 3D shapes you can pose, paint on and place on your canvas; build shapes from points; extrude or spin pen shapes into 3D
- Import 3D models: FBX, OBJ (+MTL), GLB/glTF, DAE, BLEND, STL, PLY, with their colors and textures
- Sculpt with X/Y/Z mirror, group and merge shapes, export to GLB, OBJ and STL
- Sun, bulb, spot and flood lights; glossy, metal, glass and glowing materials; realistic ray-traced render
- Professional filters, plus Lighting & gloss for photos and paintings
- Paint layers, ink lines, smudge and blur on models; posing with joints; 3D layers you can reopen and update
- 3D reference panel while drawing, turntable GIF/video, match drawing, Light & shadow for paintings
- Layers, blend modes, animation timeline, GIF / video / PSD export
- Vela Link: draw on your iPad with Apple Pencil while Vela runs on the PC

## Download

Get the latest **Vela-Setup** installer from [Releases](../../releases/latest).
The installed app checks for updates by itself and asks to restart when a new version is ready.
(The Portable version doesn't update itself.)

## Making a new release

1. Change `version` in `package.json` (for example 1.8.2 to 1.8.3).
2. Commit to `main`.

GitHub builds the installer and publishes the release automatically (see the Actions tab).

## Building on your own PC

Double-click `Build.bat`. It installs Node.js if needed and puts the app in the `dist` folder.
