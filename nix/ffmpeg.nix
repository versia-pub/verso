{ ffmpeg-headless }:

# Only what Verso uses: its own codecs, dav1d to read AV1, x264, and zlib for PNG. nixpkgs's
# headless build also links to Vulkan, PulseAudio, SRT and more.
(ffmpeg-headless.override {
  withHeadlessDeps = false;
  withDav1d = true;
  withX264 = true;
  withZlib = true;

  withSafeBitstreamReader = true;
  withHardcodedTables = true;

  buildFfmpeg = true;
  buildFfprobe = true;
  buildAvcodec = true;
  buildAvfilter = true;
  buildAvformat = true;
  buildAvutil = true;
  buildSwresample = true;
  buildSwscale = true;
}).overrideAttrs
  (old: {
    # Verso's own tests run it on the formats it accepts.
    doCheck = false;

    # Files only, so that no upload can have ffmpeg connect to anything.
    configureFlags = old.configureFlags ++ [
      "--disable-protocols"
      "--enable-protocol=file,pipe"
    ];
  })
