# mpegts.min.js

mpegts.js con dos parches de Lumina (repetirlos si se actualiza la librería):

1. `parseH264Payload`: también cuenta como fotograma clave una imagen I acompañada de SPS (variables `LSP`). Muchas emisiones
   de TDT no llevan fotogramas IDR ni la marca `random_access_indicator`; sin esto el navegador descarta todo y no sale imagen.
2. `notifyBufferedPositionChanged`: no falla si llegan datos cuando el reproductor ya se ha cerrado.
