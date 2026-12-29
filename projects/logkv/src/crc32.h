#ifndef LOGKV_CRC32_H
#define LOGKV_CRC32_H

#include <stddef.h>
#include <stdint.h>

/* CRC-32 (the zip/PNG polynomial). Pass 0 as crc to start, or the previous
 * result to continue over more data. */
uint32_t crc32_update(uint32_t crc, const void *data, size_t len);

#endif
