"""A fake mail server: accepts every message, keeps a count, sends nothing."""

import asyncio


class MailSink:
    def __init__(self) -> None:
        self.messages = 0
        self.recipients: set[str] = set()
        self.port = 0
        self._server: asyncio.Server | None = None

    async def __aenter__(self) -> "MailSink":
        self._server = await asyncio.start_server(self._talk, "127.0.0.1", 0)
        self.port = self._server.sockets[0].getsockname()[1]
        return self

    async def __aexit__(self, *_) -> None:
        self._server.close()
        await self._server.wait_closed()

    async def _talk(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        def reply(line: str) -> None:
            writer.write(f"{line}\r\n".encode("ascii"))

        try:
            reply("220 loadtest.example.com")
            while line := await reader.readline():
                command = line.decode("utf-8", "replace").strip()
                verb = command[:4].upper()
                if verb == "DATA":
                    reply("354 End with .")
                    await writer.drain()
                    while (await reader.readline()) not in (b".\r\n", b""):
                        pass
                    self.messages += 1
                    reply("250 OK")
                elif verb == "QUIT":
                    reply("221 Bye")
                    break
                else:
                    if verb == "RCPT":
                        self.recipients.add(command.partition("<")[2].partition(">")[0])
                    reply("250 OK")
                await writer.drain()
            await writer.drain()
        except ConnectionError:
            pass
        finally:
            writer.close()
