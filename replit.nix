{pkgs}: {
  deps = [
    pkgs.containerd
    pkgs.docker-compose
    pkgs.docker
    pkgs.postgresql
    pkgs.openssl
  ];
}
