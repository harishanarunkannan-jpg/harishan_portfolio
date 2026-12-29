# The full image has the C++ compiler, and the final slim one does not need it.
FROM python:3.13 AS build
WORKDIR /src
COPY . .
RUN pip wheel --no-cache-dir --wheel-dir /wheels .

FROM python:3.13-slim
COPY --from=build /wheels /wheels
RUN pip install --no-cache-dir /wheels/*.whl && rm -r /wheels \
    && useradd --create-home app && mkdir /data && chown app /data
USER app
ENV HOPSCOTCH_DATA=/data PYTHONUNBUFFERED=1
VOLUME /data
EXPOSE 8000
HEALTHCHECK --start-period=20m CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/api/health', timeout=3)"
# The first start downloads the articles and trains the model. Later starts reuse them.
CMD ["sh", "-c", "[ -f /data/articles.json ] || python -m hopscotch build; exec python -m hopscotch serve --host 0.0.0.0"]
